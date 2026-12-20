function readStr(view, offset, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function readVarLen(view, state) {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    if (state.pos >= state.end) return value;
    const byte = view.getUint8(state.pos++);
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return value;
}

function buildTempoMap(events, ticksPerBeat) {
  const sorted = [{ tick: 0, mpqn: 500000 }, ...events]
    .sort((a, b) => a.tick - b.tick);

  const segments = [];
  let accSec = 0;
  let lastTick = 0;
  let lastMpqn = 500000;

  for (const ev of sorted) {
    if (ev.tick > lastTick) {
      accSec += ((ev.tick - lastTick) / ticksPerBeat) * (lastMpqn / 1_000_000);
      lastTick = ev.tick;
    }
    lastMpqn = ev.mpqn;
    if (!segments.length || segments[segments.length - 1].tick !== ev.tick) {
      segments.push({ tick: ev.tick, sec: accSec, mpqn: ev.mpqn });
    } else {
      segments[segments.length - 1] = { tick: ev.tick, sec: accSec, mpqn: ev.mpqn };
    }
  }

  return (tick) => {
    let seg = segments[0];
    for (let i = 1; i < segments.length; i++) {
      if (segments[i].tick <= tick) seg = segments[i];
      else break;
    }
    return seg.sec + ((tick - seg.tick) / ticksPerBeat) * (seg.mpqn / 1_000_000);
  };
}

export function parseMidiFile(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (view.byteLength < 14 || readStr(view, 0, 4) !== 'MThd') {
    throw new Error('El archivo no es un MIDI válido (.mid).');
  }

  const headerLen = view.getUint32(4);
  const trackCount = view.getUint16(10);
  const division = view.getUint16(12);
  const ticksPerBeat = division & 0x7fff || 480;

  let offset = 8 + headerLen;
  const tempoEvents = [];
  const rawTracks = [];
  let maxTick = 0;
  const decoder = new TextDecoder('utf-8');

  for (let t = 0; t < trackCount; t++) {
    if (offset + 8 > view.byteLength) break;
    const chunkId = readStr(view, offset, 4);
    const chunkLen = view.getUint32(offset + 4);
    offset += 8;
    const end = Math.min(offset + chunkLen, view.byteLength);

    if (chunkId !== 'MTrk') {
      offset = end;
      continue;
    }

    const state = { pos: offset, end };
    let tick = 0;
    let lastStatus = 0;
    let trackName = '';
    const activeNotes = new Map();
    const notes = [];
    const channelCounts = new Map();

    while (state.pos < state.end) {
      tick += readVarLen(view, state);
      if (state.pos >= state.end) break;

      let status = view.getUint8(state.pos);
      if (status < 0x80) {
        status = lastStatus;
      } else {
        state.pos++;
        if (status < 0xf0) lastStatus = status;
      }

      if (status === 0xff) {
        if (state.pos >= state.end) break;
        const metaType = view.getUint8(state.pos++);
        const metaLen = readVarLen(view, state);
        const dataStart = state.pos;
        const dataEnd = Math.min(dataStart + metaLen, state.end);

        if (metaType === 0x03 && dataEnd > dataStart) {
          trackName = decoder.decode(new Uint8Array(arrayBuffer, dataStart, dataEnd - dataStart)).trim();
        } else if (metaType === 0x51 && dataEnd - dataStart === 3) {
          const mpqn =
            (view.getUint8(dataStart) << 16) |
            (view.getUint8(dataStart + 1) << 8) |
            view.getUint8(dataStart + 2);
          if (mpqn > 0) tempoEvents.push({ tick, mpqn });
        } else if (metaType === 0x2f) {
          state.pos = dataEnd;
          break;
        }
        state.pos = dataEnd;
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        const len = readVarLen(view, state);
        state.pos = Math.min(state.pos + len, state.end);
        continue;
      }

      const cmd = status & 0xf0;
      const ch = status & 0x0f;

      if (cmd === 0x90 || cmd === 0x80) {
        if (state.pos + 1 >= state.end) break;
        const midi = view.getUint8(state.pos++);
        const vel = view.getUint8(state.pos++);
        const key = `${ch}:${midi}`;
        channelCounts.set(ch, (channelCounts.get(ch) || 0) + 1);

        if (cmd === 0x90 && vel > 0) {
          if (!activeNotes.has(key)) activeNotes.set(key, []);
          activeNotes.get(key).push({ tick, vel: vel / 127, ch, midi });
        } else {
          const stack = activeNotes.get(key);
          if (stack?.length) {
            const started = stack.shift();
            notes.push({
              midi: started.midi,
              channel: started.ch,
              startTick: started.tick,
              endTick: Math.max(started.tick + 1, tick),
              velocity: started.vel,
            });
          }
        }
      } else if (cmd === 0xc0 || cmd === 0xd0) {
        state.pos += 1;
      } else {
        state.pos += 2;
      }
    }

    maxTick = Math.max(maxTick, tick);
    activeNotes.forEach((stack) => {
      stack.forEach((started) => {
        notes.push({
          midi: started.midi,
          channel: started.ch,
          startTick: started.tick,
          endTick: Math.max(started.tick + ticksPerBeat / 4, tick),
          velocity: started.vel,
        });
      });
    });

    if (notes.length > 0) {
      let mainChannel = 0;
      let bestCount = -1;
      channelCounts.forEach((cnt, ch) => {
        if (cnt > bestCount) {
          bestCount = cnt;
          mainChannel = ch;
        }
      });
      rawTracks.push({
        name: trackName || `Pista MIDI ${rawTracks.length + 1}`,
        channel: mainChannel,
        isPercussion: mainChannel === 9,
        notes,
      });
    }

    offset = end;
  }

  if (!rawTracks.length) {
    throw new Error('El archivo MIDI no contiene pistas con notas.');
  }

  const ticksToSec = buildTempoMap(tempoEvents, ticksPerBeat);
  const firstTempo = tempoEvents[0]?.mpqn || 500000;
  const bpm = Math.max(40, Math.min(260, Math.round(60_000_000 / firstTempo)));
  const duration = Math.max(1, ticksToSec(maxTick));

  const tracks = rawTracks.map((tr) => ({
    name: tr.name,
    channel: tr.channel,
    isPercussion: tr.isPercussion,
    notes: tr.notes
      .map((n) => {
        const time = ticksToSec(n.startTick);
        const endSec = ticksToSec(n.endTick);
        return {
          midi: n.midi,
          time,
          duration: Math.max(0.05, endSec - time),
          velocity: n.velocity,
        };
      })
      .sort((a, b) => a.time - b.time),
  }));

  return { duration, bpm, tracks };
}
