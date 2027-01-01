// Finishes the private build: adds the cars whose files may not be passed on. Never publish private/site on an open web page.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
const at = (p) => new URL('../private/' + p, import.meta.url);
for (const d of ['jeep', 'jeep-lite']) cpSync(at(d), at('site/private/' + d), { recursive: true });
const page = at('site/index.html'), about = 'Ghat is a 3D browser driving game on a real mountain road from Aruvankadu to Coonoor in the Nilgiri hills. Pick a car, including a Jeep, and a time of day, then drive with keyboard, gamepad or a touch steering pad and pedals.';
writeFileSync(page, readFileSync(page, 'utf8').replaceAll(' crossorigin', '').replace('</title>', `</title>\n<meta name="claude:search" content="${about}">`));
