import { useState } from 'react';
import { splitManual } from '../../assistant/src/manual';
import house from '../../seed/manual/house-manual.md?raw';
import system from '../../seed/manual/user-guide.md?raw';

const BOOKS = { system: { name: 'Using the system', sections: splitManual(system) }, house: { name: 'House rules', sections: splitManual(house) } };

export function Guide() {
  const [book, setBook] = useState<keyof typeof BOOKS>('system');
  return (
    <>
      <h1>Guide</h1>
      <div className="choices" role="group" aria-label="Guide">
        {(Object.keys(BOOKS) as (keyof typeof BOOKS)[]).map((b) => <button key={b} aria-pressed={b === book} onClick={() => setBook(b)}>{BOOKS[b].name}</button>)}
      </div>
      <div className="guide">
        {BOOKS[book].sections.map((s) => <section key={s.heading}><h2>{s.heading}</h2><p>{s.content}</p></section>)}
      </div>
    </>
  );
}
