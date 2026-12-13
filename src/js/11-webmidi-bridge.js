/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 双向 WebMIDI 桥接单例
   - 负责扫描 / 热插拔 MIDI 输入与输出端口
   - 解析 NoteOn / NoteOff / CC64 延音踏板 / CC123 全部音符关闭 / Pitch Bend
   - 浏览器无 WebMIDI 或无权限 / Node 测试环境下零异常优雅降级 */

const WebMidiBridge = (function(){
  let midiAccess = null;
  let ready = false;
  let lastError = null;
  let selectedInputId = null;
  let selectedOutputId = null;
  let inputExplicitlyCleared = false;
  let initPromise = null;
  let boundInputs = [];
  let pitchBendRange = 2;

  const LOOPBACK_WINDOW_MS = 60;
  const recentOutbound = [];

  const inputListeners = [];
  const statusListeners = [];

  function nowMs(){
    return (typeof performance !== "undefined" && typeof performance.now === "function")
      ? performance.now()
      : Date.now();
  }

  function msgSignature(data){
    if(!data || data.length < 1) return -1;
    const s = data[0] & 0xFF;
    const d1 = data.length > 1 ? (data[1] & 0x7F) : 0;
    const d2 = data.length > 2 ? (data[2] & 0x7F) : 0;
    return (s << 16) | (d1 << 8) | d2;
  }

  function pruneOutbound(now){
    let w = 0;
    for(let i = 0; i < recentOutbound.length; i++){
      const item = recentOutbound[i];
      if(now - item.at <= LOOPBACK_WINDOW_MS){
        recentOutbound[w++] = item;
      }
    }
    recentOutbound.length = w;
  }

  function recordOutbound(bytes, timestamp){
    const sig = msgSignature(bytes);
    if(sig < 0) return;
    const now = nowMs();
    pruneOutbound(now);
    const fireAt = (timestamp !== undefined && timestamp !== null && isFinite(Number(timestamp)))
      ? Number(timestamp)
      : now;
    recentOutbound.push({ sig: sig, at: fireAt });
    if(recentOutbound.length > 128) recentOutbound.splice(0, recentOutbound.length - 128);
  }

  function consumeLoopbackEcho(data){
    if(!recentOutbound.length) return false;
    const sig = msgSignature(data);
    if(sig < 0) return false;
    const now = nowMs();
    pruneOutbound(now);
    for(let i = 0; i < recentOutbound.length; i++){
      const item = recentOutbound[i];
      if(item.sig === sig && now >= item.at - 10 && (now - item.at) <= LOOPBACK_WINDOW_MS){
        recentOutbound.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  function clamp7(v){
    const n = Math.round(Number(v));
    if(!isFinite(n)) return 0;
    return Math.max(0, Math.min(127, n));
  }

  function clampCh(ch){
    const n = Math.round(Number(ch));
    if(!isFinite(n)) return 0;
    return Math.max(0, Math.min(15, n));
  }

  function normVelByte(vel){
    if(vel === undefined || vel === null || !isFinite(Number(vel))) return 100;
    const v = Number(vel);
    if(v <= 0) return 0;
    if(v > 0 && v < 1) return Math.max(1, Math.min(127, Math.round(v * 127)));
    return Math.max(0, Math.min(127, Math.round(v)));
  }

  function isSupported(){
    return typeof navigator !== "undefined"
      && navigator !== null
      && typeof navigator.requestMIDIAccess === "function";
  }

  function snapshotPort(p){
    return {
      id: p.id || "",
      name: p.name || p.id || "MIDI Port",
      manufacturer: p.manufacturer || "",
      state: p.state || "connected",
      connection: p.connection || "closed",
    };
  }

  function listMap(portMap){
    const out = [];
    if(!portMap) return out;
    if(typeof portMap.forEach === "function"){
      portMap.forEach(p => {
        if(p && p.state !== "disconnected") out.push(snapshotPort(p));
      });
    } else if(Array.isArray(portMap)){
      for(const p of portMap){
        if(p && p.state !== "disconnected") out.push(snapshotPort(p));
      }
    }
    return out;
  }

  function findPort(portMap, id){
    if(!portMap || !id) return null;
    if(typeof portMap.get === "function"){
      const p = portMap.get(id);
      return (p && p.state !== "disconnected") ? p : null;
    }
    if(typeof portMap.forEach === "function"){
      let found = null;
      portMap.forEach(p => {
        if(!found && p && p.id === id && p.state !== "disconnected") found = p;
      });
      return found;
    }
    return null;
  }

  function getInputs(){
    return midiAccess ? listMap(midiAccess.inputs) : [];
  }

  function getOutputs(){
    return midiAccess ? listMap(midiAccess.outputs) : [];
  }

  function getState(){
    const inputs = getInputs();
    const outputs = getOutputs();
    return {
      supported: isSupported(),
      ready: ready,
      error: lastError,
      inputs: inputs,
      outputs: outputs,
      inputId: selectedInputId,
      outputId: selectedOutputId,
      hasInput: !!selectedInputId,
      hasOutput: !!selectedOutputId,
    };
  }

  function notifyStatus(reason){
    const snap = getState();
    const list = statusListeners.slice();
    for(const fn of list){
      try{ fn(snap, reason || "update"); }catch(_){}
    }
  }

  function parseMessage(data){
    if(!data || data.length < 1) return null;
    const status = data[0] & 0xFF;
    // 忽略系统实时与 SysEx 消息
    if(status >= 0xF0) return null;
    const cmd = status & 0xF0;
    const channel = status & 0x0F;
    const d1 = data.length > 1 ? (data[1] & 0x7F) : 0;
    const d2 = data.length > 2 ? (data[2] & 0x7F) : 0;

    if(cmd === 0x90){
      if(d2 > 0){
        return {
          type: "noteon",
          midi: d1,
          velocity: d2 / 127,
          rawVelocity: d2,
          channel: channel,
          raw: data,
        };
      }
      return {
        type: "noteoff",
        midi: d1,
        velocity: 0,
        rawVelocity: 0,
        channel: channel,
        raw: data,
      };
    }

    if(cmd === 0x80){
      return {
        type: "noteoff",
        midi: d1,
        velocity: d2 / 127,
        rawVelocity: d2,
        channel: channel,
        raw: data,
      };
    }

    if(cmd === 0xB0){
      if(d1 === 64){
        return {
          type: "sustain",
          cc: 64,
          value: d2,
          down: d2 >= 64,
          channel: channel,
          raw: data,
        };
      }
      if(d1 === 123){
        return {
          type: "allnotesoff",
          cc: 123,
          value: d2,
          channel: channel,
          raw: data,
        };
      }
      return {
        type: "cc",
        cc: d1,
        value: d2,
        channel: channel,
        raw: data,
      };
    }

    if(cmd === 0xE0){
      const raw14 = (d2 << 7) | d1;
      const norm = raw14 >= 8192 ? (raw14 - 8192) / 8191 : (raw14 - 8192) / 8192;
      const semitones = norm * pitchBendRange;
      return {
        type: "pitchbend",
        value: raw14,
        norm: norm,
        semitones: semitones,
        channel: channel,
        raw: data,
      };
    }

    return null;
  }

  function handleMidiMessage(ev){
    if(!ev || !ev.data) return;
    // 60ms 短窗出站签名回环抑制，防止虚拟回环 / MIDI Thru 触发双音或 CC123 风暴
    if(consumeLoopbackEcho(ev.data)) return;
    const msg = parseMessage(ev.data);
    if(!msg) return;
    msg.timeStamp = ev.timeStamp || 0;
    const list = inputListeners.slice();
    for(const fn of list){
      try{ fn(msg); }catch(_){}
    }
  }

  function detachInputs(){
    for(const port of boundInputs){
      try{
        if(port && port.onmidimessage === handleMidiMessage){
          port.onmidimessage = null;
        }
      }catch(_){}
    }
    boundInputs = [];
  }

  function bindAllInputs(){
    detachInputs();
    selectedInputId = "all";
    if(midiAccess && midiAccess.inputs && typeof midiAccess.inputs.forEach === "function"){
      midiAccess.inputs.forEach(p => {
        if(p && p.state !== "disconnected"){
          p.onmidimessage = handleMidiMessage;
          boundInputs.push(p);
        }
      });
    }
  }

  function selectInput(id){
    detachInputs();
    if(id === null || id === undefined || id === ""){
      selectedInputId = null;
      inputExplicitlyCleared = true;
      notifyStatus("input");
      return true;
    }
    inputExplicitlyCleared = false;
    if(!midiAccess){
      selectedInputId = null;
      notifyStatus("input");
      return false;
    }
    if(id === "*" || id === "all"){
      bindAllInputs();
      notifyStatus("input");
      return true;
    }
    const port = findPort(midiAccess.inputs, String(id));
    if(!port){
      selectedInputId = null;
      notifyStatus("input");
      return false;
    }
    selectedInputId = port.id;
    port.onmidimessage = handleMidiMessage;
    boundInputs.push(port);
    notifyStatus("input");
    return true;
  }

  function selectOutput(id){
    if(id === null || id === undefined || id === ""){
      selectedOutputId = null;
      notifyStatus("output");
      return true;
    }
    if(!midiAccess){
      selectedOutputId = null;
      notifyStatus("output");
      return false;
    }
    const port = findPort(midiAccess.outputs, String(id));
    if(!port){
      selectedOutputId = null;
      notifyStatus("output");
      return false;
    }
    selectedOutputId = port.id;
    notifyStatus("output");
    return true;
  }

  function handleStateChange(){
    if(!midiAccess) return;
    if(selectedInputId && selectedInputId !== "all"){
      if(!findPort(midiAccess.inputs, selectedInputId)){
        detachInputs();
        selectedInputId = null;
      }
    } else if(selectedInputId === "all"){
      // 热插拔新增设备时同步挂接监听
      detachInputs();
      if(typeof midiAccess.inputs.forEach === "function"){
        midiAccess.inputs.forEach(p => {
          if(p && p.state !== "disconnected"){
            p.onmidimessage = handleMidiMessage;
            boundInputs.push(p);
          }
        });
      }
    }
    if(selectedOutputId && !findPort(midiAccess.outputs, selectedOutputId)){
      selectedOutputId = null;
    }
    notifyStatus("statechange");
  }

  function init(opts){
    if(!isSupported()){
      ready = false;
      lastError = "WebMIDI not supported";
      notifyStatus("unsupported");
      return Promise.resolve(getState());
    }
    if(midiAccess && ready){
      if(!inputExplicitlyCleared && !selectedInputId && !(opts && opts.autoSelectInput === false)){
        bindAllInputs();
      }
      notifyStatus("ready");
      return Promise.resolve(getState());
    }
    if(initPromise) return initPromise;
    try{
      const p = navigator.requestMIDIAccess({ sysex: !!(opts && opts.sysex) });
      if(!p || typeof p.then !== "function"){
        ready = false;
        lastError = "WebMIDI request failed";
        notifyStatus("error");
        return Promise.resolve(getState());
      }
      initPromise = p.then(access => {
        initPromise = null;
        midiAccess = access;
        ready = true;
        lastError = null;
        try{ midiAccess.onstatechange = handleStateChange; }catch(_){}
        // 默认自动监听全部已连接与后续热插拔的 MIDI 输入设备，确保任意页面按下琴键均可即时广播
        if(!inputExplicitlyCleared && !selectedInputId && !(opts && opts.autoSelectInput === false)){
          bindAllInputs();
        }
        notifyStatus("ready");
        return getState();
      }, err => {
        initPromise = null;
        midiAccess = null;
        ready = false;
        lastError = (err && err.message) ? err.message : "WebMIDI access denied";
        notifyStatus("error");
        return getState();
      });
      return initPromise;
    }catch(err){
      initPromise = null;
      midiAccess = null;
      ready = false;
      lastError = (err && err.message) ? err.message : "WebMIDI init error";
      notifyStatus("error");
      return Promise.resolve(getState());
    }
  }

  function autoInit(){
    if(!isSupported()) return Promise.resolve(getState());
    if(ready && midiAccess) return Promise.resolve(getState());
    return init({ autoSelectInput: true });
  }

  function sendRaw(bytes, timestamp){
    if(!midiAccess || !selectedOutputId) return false;
    const out = findPort(midiAccess.outputs, selectedOutputId);
    if(!out || typeof out.send !== "function") return false;
    try{
      recordOutbound(bytes, timestamp);
      if(timestamp !== undefined && timestamp !== null && isFinite(Number(timestamp))){
        out.send(bytes, Number(timestamp));
      } else {
        out.send(bytes);
      }
      return true;
    }catch(_){
      return false;
    }
  }

  function sendNoteOn(midi, vel, ch, timestamp){
    const status = 0x90 | clampCh(ch);
    return sendRaw([status, clamp7(midi), normVelByte(vel)], timestamp);
  }

  function sendNoteOff(midi, ch, timestamp){
    const status = 0x80 | clampCh(ch);
    return sendRaw([status, clamp7(midi), 0], timestamp);
  }

  function sendCC(cc, val, ch, timestamp){
    const status = 0xB0 | clampCh(ch);
    return sendRaw([status, clamp7(cc), clamp7(val)], timestamp);
  }

  function sendAllNotesOff(ch){
    return sendCC(123, 0, ch);
  }

  function onInput(fn){
    if(typeof fn !== "function") return function(){};
    inputListeners.push(fn);
    return function(){
      const i = inputListeners.indexOf(fn);
      if(i >= 0) inputListeners.splice(i, 1);
    };
  }

  function onStatus(fn){
    if(typeof fn !== "function") return function(){};
    statusListeners.push(fn);
    return function(){
      const i = statusListeners.indexOf(fn);
      if(i >= 0) statusListeners.splice(i, 1);
    };
  }

  function setPitchBendRange(semitones){
    const n = Number(semitones);
    if(isFinite(n) && n > 0 && n <= 24) pitchBendRange = n;
    return pitchBendRange;
  }

  return {
    init: init,
    autoInit: autoInit,
    isSupported: isSupported,
    getInputs: getInputs,
    getOutputs: getOutputs,
    selectInput: selectInput,
    selectOutput: selectOutput,
    sendNoteOn: sendNoteOn,
    sendNoteOff: sendNoteOff,
    sendCC: sendCC,
    sendAllNotesOff: sendAllNotesOff,
    onInput: onInput,
    onStatus: onStatus,
    getState: getState,
    parseMessage: parseMessage,
    setPitchBendRange: setPitchBendRange,
    getListenerCount: function(){ return inputListeners.length; },
  };
})();
