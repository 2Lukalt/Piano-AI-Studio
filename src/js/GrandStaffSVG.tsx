import React from 'react';
import { formatMidiNote, NoteEvent, TimeSignature } from './audioEngine';

interface GrandStaffSVGProps {
  events: NoteEvent[];
  selectedEventId: string | null;
  onSelectEvent: (id: string) => void;
  timeSignature: TimeSignature;
  darkMode: boolean;
}

const DIATONIC_MAP: Record<number, { step: number; accidental: '#' | null }> = {
  0: { step: 0, accidental: null },  // C
  1: { step: 0, accidental: '#' },   // C#
  2: { step: 1, accidental: null },  // D
  3: { step: 1, accidental: '#' },   // D#
  4: { step: 2, accidental: null },  // E
  5: { step: 3, accidental: null },  // F
  6: { step: 3, accidental: '#' },   // F#
  7: { step: 4, accidental: null },  // G
  8: { step: 4, accidental: '#' },   // G#
  9: { step: 5, accidental: null },  // A
  10: { step: 5, accidental: '#' },  // A#
  11: { step: 6, accidental: null }, // B
};

function midiToDiatonicStep(midi: number): { diatonic: number; accidental: '#' | null } {
  const clamped = Math.max(21, Math.min(108, Math.round(midi)));
  const pc = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  const info = DIATONIC_MAP[pc];
  return {
    diatonic: octave * 7 + info.step,
    accidental: info.accidental,
  };
}

function durationBeats(ev: NoteEvent): number {
  const base =
    ev.duration === 'whole'
      ? 4
      : ev.duration === 'half'
      ? 2
      : ev.duration === 'quarter'
      ? 1
      : ev.duration === 'eighth'
      ? 0.5
      : 0.25;
  return ev.dotted ? base * 1.5 : base;
}

function beatsPerMeasure(ts: TimeSignature): number {
  switch (ts) {
    case '2/4':
      return 2;
    case '3/4':
      return 3;
    case '4/4':
      return 4;
    case '5/4':
      return 5;
    case '6/8':
      return 3;
  }
}

export const GrandStaffSVG: React.FC<GrandStaffSVGProps> = ({
  events,
  selectedEventId,
  onSelectEvent,
  timeSignature,
  darkMode,
}) => {
  const lineSpacing = 11;
  const halfStep = lineSpacing / 2;
  const trebleTopY = 66; // F5 = step 38
  const bassTopY = 186;  // A3 = step 26
  const startX = 110;
  const eventSpacing = 54;
  const width = Math.max(760, startX + events.length * eventSpacing + 90);
  const height = 290;

  const strokeColor = darkMode ? '#cbd5e1' : '#1e293b';
  const mutedLine = darkMode ? '#475569' : '#94a3b8';
  const accentColor = '#38bdf8';

  const measureCapacity = beatsPerMeasure(timeSignature);
  let accumulatedBeats = 0;

  const [numStr, denStr] = timeSignature.split('/');

  return (
    <div className="score-scroll-container w-full overflow-x-auto rounded-xl border border-slate-700/40 bg-slate-900/50 p-2">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="select-none"
        role="img"
        aria-label="Partition musicale à deux portées Clé de Sol et Clé de Fa"
      >
        {/* Accolade gauche et barre système */}
        <line x1={38} y1={trebleTopY} x2={38} y2={bassTopY + 4 * lineSpacing} stroke={strokeColor} strokeWidth={2.5} />
        <path
          d={`M 34 ${trebleTopY} C 20 ${trebleTopY + 35}, 20 ${trebleTopY + 65}, 30 ${trebleTopY + 82} C 20 ${
            trebleTopY + 98
          }, 20 ${bassTopY + 12}, 34 ${bassTopY + 4 * lineSpacing}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.5}
        />

        {/* 5 lignes Clé de Sol */}
        {[0, 1, 2, 3, 4].map((i) => (
          <line
            key={`treble-${i}`}
            x1={38}
            y1={trebleTopY + i * lineSpacing}
            x2={width - 24}
            y2={trebleTopY + i * lineSpacing}
            stroke={mutedLine}
            strokeWidth={1.1}
          />
        ))}

        {/* 5 lignes Clé de Fa */}
        {[0, 1, 2, 3, 4].map((i) => (
          <line
            key={`bass-${i}`}
            x1={38}
            y1={bassTopY + i * lineSpacing}
            x2={width - 24}
            y2={bassTopY + i * lineSpacing}
            stroke={mutedLine}
            strokeWidth={1.1}
          />
        ))}

        {/* Symboles Clé de Sol, Clé de Fa et signature rythmique */}
        <text x={45} y={trebleTopY + 36} fontSize={44} fill={strokeColor} fontFamily="serif">
          𝄞
        </text>
        <text x={46} y={bassTopY + 31} fontSize={36} fill={strokeColor} fontFamily="serif">
          𝄢
        </text>

        <text x={82} y={trebleTopY + 19} fontSize={17} fontWeight="bold" fill={strokeColor}>
          {numStr}
        </text>
        <text x={82} y={trebleTopY + 39} fontSize={17} fontWeight="bold" fill={strokeColor}>
          {denStr}
        </text>
        <text x={82} y={bassTopY + 19} fontSize={17} fontWeight="bold" fill={strokeColor}>
          {numStr}
        </text>
        <text x={82} y={bassTopY + 39} fontSize={17} fontWeight="bold" fill={strokeColor}>
          {denStr}
        </text>

        {/* Événements musicaux (notes simples, accords, silences, barres de mesure) */}
        {events.map((ev, idx) => {
          const x = startX + idx * eventSpacing;
          const isSelected = ev.id === selectedEventId;
          const noteColor = isSelected ? accentColor : strokeColor;

          accumulatedBeats += durationBeats(ev);
          const showBarline = accumulatedBeats >= measureCapacity - 0.01;
          if (showBarline) {
            accumulatedBeats = 0;
          }

          if (ev.isRest) {
            const restGlyph =
              ev.duration === 'whole'
                ? '𝄻'
                : ev.duration === 'half'
                ? '𝄼'
                : ev.duration === 'quarter'
                ? '𝄽'
                : ev.duration === 'eighth'
                ? '𝄾'
                : '𝄿';
            return (
              <g key={ev.id} onClick={() => onSelectEvent(ev.id)} className="cursor-pointer">
                <text x={x - 6} y={trebleTopY + 28} fontSize={26} fill={noteColor}>
                  {restGlyph}
                </text>
                {showBarline && (
                  <line
                    x1={x + eventSpacing * 0.55}
                    y1={trebleTopY}
                    x2={x + eventSpacing * 0.55}
                    y2={bassTopY + 4 * lineSpacing}
                    stroke={mutedLine}
                    strokeWidth={1.2}
                  />
                )}
              </g>
            );
          }

          const trebleMidis = ev.midis.filter((m) => m >= 60);
          const bassMidis = ev.midis.filter((m) => m < 60);
          const isHollow = ev.duration === 'whole' || ev.duration === 'half';
          const hasStem = ev.duration !== 'whole';
          const hasFlag = ev.duration === 'eighth' || ev.duration === 'sixteenth';

          const renderStaffGroup = (groupMidis: number[], isTreble: boolean) => {
            if (groupMidis.length === 0) return null;
            const refStep = isTreble ? 38 : 26; // F5 = 38, A3 = 26
            const baseY = isTreble ? trebleTopY : bassTopY;
            const ys = groupMidis.map((m) => {
              const { diatonic } = midiToDiatonicStep(m);
              return baseY + (refStep - diatonic) * halfStep;
            });
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            const avgY = (minY + maxY) / 2;
            const stemUp = avgY >= baseY + 2 * lineSpacing;

            return (
              <g>
                {groupMidis.map((midi, nIdx) => {
                  const { diatonic, accidental } = midiToDiatonicStep(midi);
                  const y = baseY + (refStep - diatonic) * halfStep;
                  const info = formatMidiNote(midi);

                  // Lignes supplémentaires
                  const ledgerYs: number[] = [];
                  if (isTreble) {
                    if (diatonic <= 28) {
                      for (let s = 28; s >= diatonic; s -= 2) {
                        ledgerYs.push(baseY + (refStep - s) * halfStep);
                      }
                    } else if (diatonic >= 40) {
                      for (let s = 40; s <= diatonic; s += 2) {
                        ledgerYs.push(baseY + (refStep - s) * halfStep);
                      }
                    }
                  } else {
                    if (diatonic >= 28) {
                      for (let s = 28; s <= diatonic; s += 2) {
                        ledgerYs.push(baseY + (refStep - s) * halfStep);
                      }
                    } else if (diatonic <= 16) {
                      for (let s = 16; s >= diatonic; s -= 2) {
                        ledgerYs.push(baseY + (refStep - s) * halfStep);
                      }
                    }
                  }

                  return (
                    <g key={`${ev.id}-${midi}-${nIdx}`}>
                      {ledgerYs.map((ly, lIdx) => (
                        <line
                          key={lIdx}
                          x1={x - 11}
                          y1={ly}
                          x2={x + 11}
                          y2={ly}
                          stroke={strokeColor}
                          strokeWidth={1.2}
                        />
                      ))}

                      {accidental === '#' && (
                        <text x={x - 18} y={y + 4} fontSize={14} fontWeight="bold" fill={noteColor}>
                          ♯
                        </text>
                      )}

                      <ellipse
                        cx={x}
                        cy={y}
                        rx={6.2}
                        ry={4.6}
                        transform={`rotate(-18 ${x} ${y})`}
                        fill={isHollow ? (darkMode ? '#0f172a' : '#ffffff') : noteColor}
                        stroke={noteColor}
                        strokeWidth={1.8}
                      />

                      {ev.dotted && (
                        <circle cx={x + 10} cy={y - 2} r={2} fill={noteColor} />
                      )}

                      {isSelected && (
                        <text x={x - 12} y={isTreble ? 18 : height - 8} fontSize={10} fill={accentColor}>
                          {info.fr}
                        </text>
                      )}
                    </g>
                  );
                })}

                {hasStem && (
                  <g>
                    <line
                      x1={stemUp ? x + 5.5 : x - 5.5}
                      y1={stemUp ? maxY : minY}
                      x2={stemUp ? x + 5.5 : x - 5.5}
                      y2={stemUp ? minY - 28 : maxY + 28}
                      stroke={noteColor}
                      strokeWidth={1.5}
                    />
                    {hasFlag && (
                      <path
                        d={
                          stemUp
                            ? `M ${x + 5.5} ${minY - 28} Q ${x + 15} ${minY - 21}, ${x + 11} ${minY - 12}`
                            : `M ${x - 5.5} ${maxY + 28} Q ${x + 4} ${maxY + 21}, ${x} ${maxY + 12}`
                        }
                        fill="none"
                        stroke={noteColor}
                        strokeWidth={1.8}
                      />
                    )}
                    {ev.duration === 'sixteenth' && (
                      <path
                        d={
                          stemUp
                            ? `M ${x + 5.5} ${minY - 21} Q ${x + 15} ${minY - 14}, ${x + 11} ${minY - 5}`
                            : `M ${x - 5.5} ${maxY + 21} Q ${x + 4} ${maxY + 14}, ${x} ${maxY + 5}`
                        }
                        fill="none"
                        stroke={noteColor}
                        strokeWidth={1.8}
                      />
                    )}
                  </g>
                )}
              </g>
            );
          };

          return (
            <g key={ev.id} onClick={() => onSelectEvent(ev.id)} className="cursor-pointer">
              <rect
                x={x - 20}
                y={22}
                width={40}
                height={height - 36}
                rx={6}
                fill={isSelected ? 'rgba(56, 189, 248, 0.12)' : 'transparent'}
              />
              {renderStaffGroup(trebleMidis, true)}
              {renderStaffGroup(bassMidis, false)}
              {showBarline && (
                <line
                  x1={x + eventSpacing * 0.55}
                  y1={trebleTopY}
                  x2={x + eventSpacing * 0.55}
                  y2={bassTopY + 4 * lineSpacing}
                  stroke={mutedLine}
                  strokeWidth={1.2}
                />
              )}
            </g>
          );
        })}

        {/* Double barre finale */}
        <line
          x1={width - 28}
          y1={trebleTopY}
          x2={width - 28}
          y2={bassTopY + 4 * lineSpacing}
          stroke={strokeColor}
          strokeWidth={1.2}
        />
        <line
          x1={width - 23}
          y1={trebleTopY}
          x2={width - 23}
          y2={bassTopY + 4 * lineSpacing}
          stroke={strokeColor}
          strokeWidth={2.8}
        />
      </svg>
    </div>
  );
};
