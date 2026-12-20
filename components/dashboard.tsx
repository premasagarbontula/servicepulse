'use client';

import { useEffect, useMemo, useState } from 'react';
import { compareService, dateRange, summarize, validDate, type Dataset } from '../lib/usage';

const number = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', { style:'currency', currency:'USD', maximumFractionDigits:2 });
const percent = (value?: number | null) => value == null ? '—' : value.toFixed(2) + '%';
const shortDate = (value: string) => new Date(value+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const deltaText = (value: number) => Math.abs(value) < 0.005 ? '0.00 pp' : (value > 0 ? '+' : '') + value.toFixed(2) + ' pp';

export default function Dashboard() {
  const [data, setData] = useState<Dataset | null>(null);
  const [failure, setFailure] = useState('');
  const [service, setService] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reload, setReload] = useState(0);
  const [sort, setSort] = useState<'change'|'rate'|'requests'|'cost'>('change');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/usage', {signal: controller.signal})
      .then(response => { if (!response.ok) throw new Error('Could not load usage data.'); return response.json() as Promise<Dataset>; })
      .then(result => { setData(result); setFrom(result.minDate); setTo(result.maxDate); setFailure(''); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error instanceof Error ? error.message : 'Could not load usage data.'); });
    return () => controller.abort();
  }, [reload]);

  const model = useMemo(() => {
    if (!data || !validDate(from) || !validDate(to) || from > to || from < data.minDate || to > data.maxDate) return null;
    const q = query.trim().toLowerCase();
    const services = data.services.filter(s => (!service || s===service) &&
      (!q || s.includes(q) || data.rows.some(row => row.service===s && row.region.includes(q))));
    const rows = data.rows.filter(row => services.includes(row.service) && row.date >= from && row.date <= to &&
      (!q || row.service.includes(q) || row.region.includes(q)));
    const days = dateRange(from,to);
    const daily = days.map(date => {
      const subset = rows.filter(row => row.date === date);
      return { date, observations: subset.length, ...summarize(subset) };
    });
    const table = services.map(name => {
      const subset = rows.filter(row => row.service === name);
      return { name, region: [...new Set(subset.map(r=>r.region))].join(', '), records: new Set(subset.map(r=>r.date)).size,
        ...summarize(subset), change: compareService(subset,to) };
    });
    const alerts = table.filter(row => row.change?.worsening).sort((a,b) => b.change!.delta-a.change!.delta);
    const missing = table.reduce((n,r) => n + days.length-r.records, 0);
    return { rows, daily, table, alerts, missing, days:days.length, totals:summarize(rows) };
  }, [data, service, query, from, to]);

  const reset = () => { if(data) {setService('');setQuery('');setFrom(data.minDate);setTo(data.maxDate);} };
  const sortedTable = model ? [...model.table].sort((a,b) => {
    if (sort==='requests') return b.requests-a.requests;
    if (sort==='cost') return (b.cost??-1)-(a.cost??-1);
    if (sort==='rate') return (b.errorRate??-1)-(a.errorRate??-1);
    return (b.change?.delta??-Infinity)-(a.change?.delta??-Infinity) || (b.errorRate??-1)-(a.errorRate??-1);
  }) : [];
  const maxRate = model ? Math.max(0.5, Math.ceil(Math.max(0,...model.daily.map(d=>d.errorRate??0))*2)/2) : 1;
  const issue = model?.alerts[0];

  return <div className="shell">
    <aside className="sidebar">
      <a href="/" className="brand"><span className="brand-mark" aria-hidden="true"><span/><span/><span/></span><span>service<span className="brand-accent">pulse</span></span></a>
      <div className="workspace">OPERATIONS</div>
      <a className="nav active" href="#overview"><span aria-hidden="true">▥</span> Overview</a>
      <a className="nav" href="#services"><span aria-hidden="true">▤</span> Services</a>
      <a className="nav" href="#quality"><span aria-hidden="true">◇</span> Data quality</a>
      <div className="side-bottom"><div className="source-dot"/> <div>Dataset snapshot<small>October 2026</small></div></div>
    </aside>
    <main id="overview">
      <header className="topline"><span>Operations / <strong>Overview</strong></span><span className="snapshot"><span/> Historical data</span></header>
      <div className="content">
        <div className="heading"><div><h1>Operations overview</h1><p>Monitor reliability, usage and spend across your services.</p></div>{data && validDate(from) && validDate(to) && <div className="period"><span aria-hidden="true">◷</span> {shortDate(from)} – {shortDate(to)}, {to.slice(0,4)}</div>}</div>
        {failure && <section className="panel error" role="alert">{failure} <button onClick={()=>{setFailure('');setReload(n=>n+1)}}>Retry</button></section>}
        {!data && !failure && <section className="panel" role="status">Loading service usage…</section>}
        {data && <>
          <section className="filters" aria-label="Filters">
            <label>Service<select aria-label="Service" value={service} onChange={e=>setService(e.target.value)}><option value="">All services</option>{data.services.map(s=><option key={s}>{s}</option>)}</select></label>
            <label>From<input type="date" min={data.minDate} max={to || data.maxDate} value={from} onChange={e=>setFrom(e.target.value)}/></label>
            <label>To<input type="date" min={from || data.minDate} max={data.maxDate} value={to} onChange={e=>setTo(e.target.value)}/></label>
            <label className="search-label">Search<input type="search" placeholder="Service or region" value={query} onChange={e=>setQuery(e.target.value)}/></label>
            <button className="reset" onClick={reset}>Reset filters</button>
          </section>
          {(!model || from<data.minDate || to>data.maxDate) ? <section className="panel" role="alert">Select a valid date range within the dataset.</section> : !model.rows.length ?
            <section className="panel empty-state" role="status"><h2>No matching records</h2><p>No service usage matches the current filters. Try a different service, date range or search term.</p><button type="button" className="reset" onClick={reset}>Reset filters</button></section> : <>
            {issue ? <section className="alert"><div className="alert-icon" aria-hidden="true">!</div><div><h2>{issue.name} needs attention</h2><p>Recent error rate rose from <strong>{percent(issue.change!.before)}</strong> to <strong>{percent(issue.change!.now)}</strong> ({deltaText(issue.change!.delta)}). Investigate recent failures.{model.alerts.length>1 ? ' '+(model.alerts.length-1)+' other service(s) also flagged.' : ''}</p></div><button onClick={()=>{setService(issue.name);setQuery('');}}>View service <span aria-hidden="true">→</span></button></section> :
            <section className="neutral"><span aria-hidden="true">ⓘ</span> {model.table.some(r=>r.change) ? 'No services meet the worsening-error threshold in this selection.' : 'Not enough observations for a seven-day comparison.'}</section>}
            <div className="metrics">
              <article className="metric"><div className="metric-label">Observed Requests <span aria-hidden="true">#</span></div><strong>{number.format(model.totals.requests)}</strong><p>{model.rows.length} service-day records</p></article>
              <article className="metric"><div className="metric-label">Observed Error Rate <span aria-hidden="true">◎</span></div><strong>{percent(model.totals.errorRate)}</strong><p>{number.format(model.totals.errors)} failed requests · weighted by traffic</p></article>
              <article className="metric"><div className="metric-label">Recorded spend <span aria-hidden="true">$</span></div><strong>{model.totals.cost===null?'—':currency.format(model.totals.cost)}</strong><p>{model.totals.costMissing ? model.totals.costMissing+' invalid/missing costs excluded' : 'Sum of valid daily costs'}</p></article>
            </div>
            <section className="panel trend">
              <div className="panel-head"><div><h2>Daily error rate</h2><p>Failed requests as a share of observed traffic</p></div><span className="legend"><i/> Error rate</span></div>
              <div className="chart-scroll"><div className={'chart '+(model.daily.length>10?'dense-chart':'')} style={{minWidth:Math.max(280, model.daily.length*(model.daily.length<=10?46:17))}}>
                <div className="axis">{[1,.75,.5,.25,0].map(x=><div key={x}>{(maxRate*x).toFixed(2)}%</div>)}</div>
                <div className="plot-area">
                  <div className="gridlines" aria-hidden="true">{[0,1,2,3,4].map(x=><i key={x}/>)}</div>
                  <div className="bars">{model.daily.map(d=><div className="bar-col" key={d.date} title={shortDate(d.date)+': '+percent(d.errorRate)+' · '+d.observations+' record(s)'}><div className={'bar '+(d.errorRate===null?'missing-bar':'')} style={{height:d.errorRate===null?'2px':Math.max(1,d.errorRate/maxRate*100)+'%'}}/></div>)}</div>
                  <div className="x-axis">{model.daily.map((d,i)=><span key={d.date}>{i===0 || i===model.daily.length-1 || (model.daily.length<=10 || (i%5===0 && i<model.daily.length-5)) ? shortDate(d.date) : ''}</span>)}</div>
                </div>
              </div></div>
              <details className="chart-data"><summary>View daily values</summary><div className="daily-values">{model.daily.map(d=><div key={d.date}>{shortDate(d.date)} <strong>{percent(d.errorRate)}</strong></div>)}</div></details>
            </section>
            <section className="panel services" id="services">
              <div className="panel-head"><div><h2>Service performance</h2><p>Compare services and prioritize reliability issues.</p></div><span className="count">{model.table.length} services</span></div>
              <p className="mobile-hint">Scroll horizontally to see all metrics.</p><div className="table-wrap"><table>
                <caption className="sr-only">Service performance from {shortDate(from)} to {shortDate(to)}</caption>
                <thead><tr><th scope="col">Service</th><th scope="col" aria-sort={sort==='requests'?'descending':'none'}><button type="button" onClick={()=>setSort('requests')}>Requests {sort==='requests'&&<span aria-hidden="true">↓</span>}</button></th><th scope="col" aria-sort={sort==='rate'?'descending':'none'}><button type="button" onClick={()=>setSort('rate')}>Error rate {sort==='rate'&&<span aria-hidden="true">↓</span>}</button></th><th scope="col">Median daily p95</th><th scope="col" aria-sort={sort==='cost'?'descending':'none'}><button type="button" onClick={()=>setSort('cost')}>Spend {sort==='cost'&&<span aria-hidden="true">↓</span>}</button></th><th scope="col" aria-sort={sort==='change'?'descending':'none'}><button type="button" onClick={()=>setSort('change')}>7d error change {sort==='change'&&<span aria-hidden="true">↓</span>}</button></th></tr></thead>
                <tbody>{sortedTable.map(row=><tr key={row.name}>
                  <th scope="row"><button type="button" className="service-link" onClick={()=>{setService(row.name);setQuery('')}}>{row.name}</button><small>{row.region || 'No matching records'}{row.records < model.days ? ' · '+row.records+'/'+model.days+' days' : ''}</small></th>
                  <td>{number.format(row.requests)}</td><td>{percent(row.errorRate)}</td><td>{row.medianP95===null?'—':number.format(row.medianP95)+' ms'}{row.latencyMissing>0 && <small>{row.latencyMissing} missing</small>}</td><td>{row.cost===null?'—':currency.format(row.cost)}{row.costMissing>0 && <small>Partial</small>}</td><td>{row.change ? <span className={row.change.worsening?'status warning':row.change.delta<=-0.005?'status improved':'status quiet'}>{deltaText(row.change.delta)}</span>:<span className="muted">—</span>}</td>
                </tr>)}</tbody>
              </table></div>
              <div className="footnote">Change compares the final 7 calendar days with the 7 before them, within the selected range. A flag means a rise of at least 0.25 percentage points and 50% relative, with at least 5 observed days in each window.</div>
            </section>
            <section className="panel quality" id="quality">
              <div className="panel-head"><div><h2>Data quality</h2><p>Coverage for this selection; cleaning counts for the full source.</p></div><span className="count">{data.quality.acceptedRows}/{data.quality.sourceRows} accepted</span></div>
              <div className="quality-grid"><div><strong>{model.missing}</strong><span>Missing service-days in selection</span></div><div><strong>{data.quality.duplicates}</strong><span>Exact duplicate removed</span></div><div><strong>{data.quality.conflicts}</strong><span>Conflicting row excluded</span></div><div><strong>{data.quality.missingLatency}</strong><span>Missing latency values</span></div><div><strong>{data.quality.excludedCosts}</strong><span>Invalid/missing spend values</span></div></div>
              <p className="footnote">No missing observations are filled with zero. One negative cost is treated as unknown. The conflicting service name is not reassigned without evidence. Median daily p95 is a summary of available daily percentiles, not a global request-level p95.</p>
            </section>
            <footer>Source: supplied service-usage.json · All dates UTC · USD</footer>
          </>}
        </>}
      </div>
    </main>
  </div>;
}
