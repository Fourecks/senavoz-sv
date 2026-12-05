import { useState } from 'react';
import { labelKey, type Sign } from './lib/db';
import { catalogGroups, searchKey, universityDictionary } from './lib/catalog';

type Props = {
  signs: Sign[];
  sampleCounts: Map<string, number>;
  onPractice: (label: string) => void;
};

export default function Catalog({ signs, sampleCounts, onPractice }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const key = searchKey(query);
  const known = new Map(signs.map((sign) => [labelKey(sign.label), sign]));
  const groups = catalogGroups
    .filter((group) => !category || category === group.name)
    .map((group) => ({ ...group, terms: group.terms.filter((term) => searchKey(term).includes(key)) }))
    .filter((group) => group.terms.length);
  const resultCount = groups.reduce((total, group) => total + group.terms.length, 0);

  return (
    <section className="setup-card catalog" aria-label="Catálogo de LESSA">
      <p>Consulta los recursos y agrega palabras para practicar. La cámara reconoce las que tienen ejemplos guardados.</p>
      <p className="catalog-dictionary"><a href={universityDictionary} target="_blank" rel="noreferrer">Abrir diccionario DEES-LESSA de la UES</a></p>
      <div className="catalog-filters">
        <label>Buscar palabra<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label>Categoría<select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Todas</option>
          {catalogGroups.map((group) => <option key={group.name}>{group.name}</option>)}
        </select></label>
      </div>
      <p className="catalog-count" aria-live="polite">{resultCount} {resultCount === 1 ? 'entrada' : 'entradas'}</p>
      {groups.map((group) => <details key={group.name} open={Boolean(query || category) || undefined}>
        <summary>{group.name} <span>{group.terms.length}</span></summary>
        <a className="catalog-source" href={group.url} target="_blank" rel="noreferrer">{group.source} ↗</a>
        <ul className="catalog-terms">{group.terms.map((term) => {
          const sign = known.get(labelKey(term));
          const count = sign ? sampleCounts.get(sign.id) ?? 0 : 0;
          return <li key={term}>
            <button type="button" onClick={() => onPractice(term)}
              aria-label={count ? `Practicar ${term}, ${count} ejemplos guardados` : `Preparar ${term} para entrenar`}>
              {term}{count > 0 && <span aria-hidden="true"> · {count}</span>}
            </button>
          </li>;
        })}</ul>
      </details>)}
      {!resultCount && <p>Prueba otro término o selecciona todas las categorías.</p>}
    </section>
  );
}
