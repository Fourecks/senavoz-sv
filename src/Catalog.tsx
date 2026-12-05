import { useState } from 'react';
import { labelKey, type Sign } from './lib/db';
import { catalogGroups, searchKey, universityDictionary } from './lib/catalog';

type Props = {
  signs: Sign[];
  sampleCounts: Map<string, number>;
  busy: boolean;
  onPractice: (label: string) => void;
};

export default function Catalog({ signs, sampleCounts, busy, onPractice }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [trainedOnly, setTrainedOnly] = useState(false);
  const key = searchKey(query);
  const known = new Map(signs.map((sign) => [labelKey(sign.label), sign]));
  const trained = signs.filter((sign) => (sampleCounts.get(sign.id) ?? 0) > 0 && searchKey(sign.label).includes(key));
  const groups = catalogGroups
    .filter((group) => !category || category === group.name)
    .map((group) => ({ ...group, terms: group.terms.filter((term) => searchKey(term).includes(key)) }))
    .filter((group) => group.terms.length);
  const resultCount = groups.reduce((total, group) => total + group.terms.length, 0);

  return (
    <section className="setup-card catalog" aria-label="Catálogo de LESSA">
      <p>Consulta las referencias o selecciona una entrada para entrenarla con la cámara.</p>
      <p className="catalog-dictionary"><a href={universityDictionary} target="_blank" rel="noreferrer">Abrir diccionario DEES-LESSA de la UES</a></p>
      <div className="catalog-filters">
        <label>Buscar palabra<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label>Categoría<select value={category} disabled={trainedOnly} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Todas</option>
          {catalogGroups.map((group) => <option key={group.name}>{group.name}</option>)}
        </select></label>
        <label className="trained-filter"><input type="checkbox" checked={trainedOnly}
          onChange={(event) => setTrainedOnly(event.target.checked)} /> Solo entrenadas</label>
      </div>
      {trainedOnly ? <ul className="catalog-terms">{trained.map((sign) => <li key={sign.id}>
        <button type="button" disabled={busy} onClick={() => onPractice(sign.label)}>
          {sign.label} · {sampleCounts.get(sign.id)} ejemplos
        </button>
      </li>)}</ul> : <>
      <p className="catalog-count" aria-live="polite">{resultCount} {resultCount === 1 ? 'entrada' : 'entradas'}</p>
      {groups.map((group) => <details key={group.name} open={Boolean(query || category) || undefined}>
        <summary>{group.name} <span>{group.terms.length}</span></summary>
        <a className="catalog-source" href={group.url} target="_blank" rel="noreferrer">{group.source} ↗</a>
        <ul className="catalog-terms">{group.terms.map((term) => {
          const sign = known.get(labelKey(term));
          const count = sign ? sampleCounts.get(sign.id) ?? 0 : 0;
          return <li key={term}>
            <button type="button" disabled={busy} onClick={() => onPractice(term)}
              aria-label={count ? `Practicar ${term}, ${count} ejemplos guardados` : `Preparar ${term} para entrenar`}>
              {term}{count > 0 && <span aria-hidden="true"> · {count}</span>}
            </button>
          </li>;
        })}</ul>
      </details>)}
      {!resultCount && <p>Prueba otro término o selecciona todas las categorías.</p>}
      </>}
      {trainedOnly && !trained.length && <p>No hay señas entrenadas para esa búsqueda.</p>}
    </section>
  );
}
