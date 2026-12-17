import {readFileSync,writeFileSync} from 'node:fs';
const source=readFileSync(new URL('./platform.yaml',import.meta.url),'utf8');
const docs=source.split('\n---\n');
const workload=docs.filter(d=>/kind: (Deployment|Service|HorizontalPodAutoscaler|PodDisruptionBudget)\b/.test(d)).join('\n---\n');
const ingest=workload.replaceAll('drama-api','drama-ingest').replaceAll('role: api','role: ingest').replace('value: api','value: ingest');
const worker=workload.replaceAll('drama-api','drama-worker').replaceAll('role: api','role: worker').replace('value: api','value: worker');
writeFileSync(new URL('./workloads.yaml',import.meta.url),`${source}\n---\n${ingest}\n---\n${worker}\n`);
