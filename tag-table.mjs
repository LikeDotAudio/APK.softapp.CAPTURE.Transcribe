// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
// THE ONE TABLE (ROAD-3494): the equipment-tag index is an APKTable
// (vendor/apk-table, held to /FrontEnd/shared by check.sh webshared), so any
// script reaches it as APKTable.get('transcribe-tags'). A tag is a text badge,
// each occurrence a chip that seeks the player; nothing is written as HTML.
export function tagTable(host, tags, seek) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  return globalThis.APKTable.create(host, {
    id: 'transcribe-tags',
    editable: false,
    searchPlaceholder: 'Filter tags',
    columns: [
      { key: 'tag', label: 'Equipment / Asset Tag', render: (v) => el('span', 'detected-tag-badge', v) },
      { key: 'count', label: 'Occurrences', type: 'number' },
      { key: 'times', label: 'Timecodes', render: (v, row) => {
        const box = document.createElement('span');
        for (const o of row.occurrences) {
          const chip = el('span', 'ts-chip', o.timestampLabel);
          chip.style.marginRight = '4px';
          if (o.timestamp !== null && o.timestamp !== undefined) chip.onclick = () => seek(Number(o.timestamp));
          box.appendChild(chip);
        }
        return box;
      } },
    ],
    rows: tags.map((tg) => ({ tag: tg.tag, count: tg.occurrences.length, times: tg.occurrences.map((o) => o.timestampLabel).join(' '), occurrences: tg.occurrences })),
  });
}
