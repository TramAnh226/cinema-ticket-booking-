// Run from the repository root: node scripts/generate-movie-posters.mjs
// No dependencies or external images. Original demo artwork; not official posters.
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'services/api/src/db/fixtures/catalog.seed.json'), 'utf8'));
const out = path.join(root, 'apps/web/public/images/movies');
const esc = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const circle = (x,y,r,fill,extra='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const rect = (x,y,w,h,fill,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const p = (d,fill,extra='')=>`<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (x,y,X,Y,col,w=2,op=1)=>`<path d="M${x} ${y}L${X} ${Y}" fill="none" stroke="${col}" stroke-width="${w}" opacity="${op}"/>`;
const person=(x,y,s,col)=>`<g transform="translate(${x} ${y}) scale(${s})">${circle(0,-82,26,col)}${p('M-20 -54 Q-47 -42 -45 13 L-32 90 L-8 90 L0 26 L8 90 L32 90 L45 13 Q47 -42 20 -54Z',col)}</g>`;
const heart=(x,y,s,col)=>`<g transform="translate(${x} ${y}) scale(${s})">${p('M0 35 C-100 -22 -49 -87 0 -40 C49 -87 100 -22 0 35Z',col)}</g>`;
const tree=(x,y,s,col)=>`<g transform="translate(${x} ${y}) scale(${s})">${rect(-7,-15,14,110,col)}${p('M0 -175 L-72 -38 H-38 L-98 22 H-48 L-116 79 H116 L48 22 H98 L38 -38 H72Z',col)}</g>`;
const mountains=(col)=>p('M0 475 L120 300 197 417 317 223 470 401 600 310 V700 H0Z',col);
const wave=(y,col)=>p(`M0 ${y} Q130 ${y-75} 280 ${y} T600 ${y-30} V900 H0Z`,col);
function rand(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)}
const stars=(r,n=55,col='#fff')=>Array.from({length:n},()=>circle(Math.round(r()*600),Math.round(r()*570),(.6+r()*2).toFixed(1),col,`opacity="${(.1+r()*.5).toFixed(2)}"`)).join('');
const ring=(x,y,r,c,w=2,op=.6)=>circle(x,y,r,'none',`stroke="${c}" stroke-width="${w}" opacity="${op}"`);
const frame=(x,y,w,h,c)=>rect(x,y,w,h,'none',`stroke="${c}" stroke-width="2" opacity=".5"`);
// [lines of title, top color, bottom color, accent, art function, genre label]
const art={
'bat-ca-ba-tay-2026': [['BẮT CÁ','BA TAY'],'#411445','#150d23','#ffb2a4',()=>`${circle(300,255,185,'#f36b8f','opacity=".25"')}${heart(300,220,2.05,'#fd90ab')}${heart(300,220,1.65,'#48152c')}${person(145,415,1.4,'#e5a1a6')}${person(300,400,1.65,'#ffe0c2')}${person(455,415,1.4,'#ad7095')}${wave(515,'#2b1637')}`,'TÌNH CẢM / HÀI'],
'con-mat-thu-ba-2026': [['CON MẮT','THỨ BA'],'#240c24','#080a16','#f5a17f',()=>`${circle(300,280,205,'#bd3849','opacity=".13"')}${[210,175,140].map(r=>ring(300,280,r,'#d85358',2,.3)).join('')}${p('M55 282 Q300 42 545 282 Q300 520 55 282Z','#e2aaa1')}${p('M70 282 Q300 90 530 282 Q300 468 70 282Z','#34151e')}${circle(300,282,91,'#ba3746')}${ring(300,282,69,'#fc8b65',5)}${circle(300,282,40,'#080a16')}${circle(324,258,14,'#f9d2ab')}${p('M300 84 L310 146 300 164 290 146Z','#f1a78d')}`,'KINH DỊ'],
 'trai-giam-hanh-phuc-2026': [['TRẠI GIAM','HẠNH PHÚC'],'#24545d','#102333','#ffe19a',()=>`${circle(300,263,190,'#f2c67e')}${[110,205,300,395,490].map(x=>rect(x,68,18,490,'#12343e','opacity=".9"')).join('')}${rect(78,120,444,15,'#12343e')}${person(250,390,1.5,'#fff1c2')}${person(350,410,1.2,'#ec9a58')}${p('M0 520 Q300 465 600 520 V900 H0Z','#142c3c')}`,'HÀI / GIA ĐÌNH'],
 'phi-vu-bong-tuyet-vang-2026': [['PHI VỤ','BÔNG TUYẾT','VÀNG'],'#194d6c','#101b31','#f8d985',()=>`${mountains('#163e57')}${circle(300,260,205,'#73cde5','opacity=".17"')}${[0,60,120,180,240,300].map(a=>`<g transform="translate(300 270) rotate(${a})">${p('M0 0V-185 M0 -105 L-44 -145 M0 -105 L44 -145 M0 -155 L-24 -179 M0 -155 L24 -179','none','stroke="#ffda80" stroke-width="9" stroke-linecap="round"')}</g>`).join('')}${circle(300,270,20,'#fff1ba')}${wave(550,'#14283d')}`,'HÀNH ĐỘNG / HÀI'],
 'dune-phan-hai': [['DUNE','PHẦN HAI'],'#ae512c','#20131f','#ffce91',()=>`${circle(300,225,156,'#ffb56d')}${p('M0 455 Q200 260 385 450 T600 420 V690H0Z','#8f3928')}${p('M0 535 Q200 380 600 510 V800H0Z','#512631')}${person(300,450,1.1,'#1c1822')}${p('M0 520 Q200 445 600 600 V900H0Z','#38202a')}`,'KHOA HỌC VIỄN TƯỞNG'],
 'nhung-manh-ghep-cam-xuc-2': [['NHỮNG MẢNH GHÉP','CẢM XÚC 2'],'#563da0','#241c54','#f9e48b',()=>`${[[143,210,93,'#f7c95c'],[320,150,100,'#71c8d2'],[453,298,95,'#ef787a'],[220,386,112,'#95d28f'],[395,444,64,'#b39bec']].map(([x,y,r,c])=>`${circle(x,y,r,c)}${circle(x-r*.26,y-r*.09,r*.09,'#312446')}${circle(x+r*.26,y-r*.09,r*.09,'#312446')}${p(`M${x-r*.22} ${y+r*.25} Q${x} ${y+r*.45} ${x+r*.22} ${y+r*.25}`,'none','stroke="#312446" stroke-width="5" stroke-linecap="round"')}`).join('')}`,'HOẠT HÌNH / GIA ĐÌNH'],
 'oppenheimer': [['OPPENHEIMER'],'#632b29','#130f1d','#ffc47e',()=>`${[210,170,135,105].map((r,i)=>circle(300,300,r,['#d86b30','#f19843','#ffd47b','#fff2bc'][i],`opacity="${.35+i*.16}"`)).join('')}${Array.from({length:12},(_,i)=>`<g transform="rotate(${i*30} 300 300)">${line(300,100,300,60,'#ffb56e',2,.5)}</g>`).join('')}${person(300,450,2.0,'#201623')}${p('M0 560 Q300 465 600 560 V900 H0Z','#201623')}`,'TIỂU SỬ / LỊCH SỬ'],
 'ngay-con-con-me-2026': [['NGÀY CON','CÒN MẸ'],'#a36e55','#3a2133','#ffe1a7',()=>`${circle(300,260,175,'#ffd29a')}${p('M0 500 L120 380 220 440 330 340 600 500 V800H0Z','#89584d')}${p('M92 500 V305 L210 220 328 305 V500Z','#633e3d')}${rect(178,355,64,145,'#e2af75')}${person(335,440,1.5,'#50313a')}${person(408,475,.85,'#50313a')}${wave(535,'#573843')}`,'GIA ĐÌNH / CHÍNH KỊCH'],
 'wildwood-2026': [['WILDWOOD','LỜI TIÊN TRI','CỦA KHU RỪNG'],'#164a48','#0d242d','#e8d69b',()=>`${circle(300,250,160,'#e6cb8a')}${mountains('#53736a')}${[[-30,355,2.25],[95,350,1.6],[510,355,1.7],[625,355,2.1]].map(([x,y,s])=>tree(x,y,s,'#173e3c')).join('')}${p('M0 530 Q300 470 600 530 V900H0Z','#163735')}${person(300,453,.92,'#efca87')}${p('M280 420 L252 460 274 480 318 460 320 420Z','#bc6451')}`,'PHIÊU LƯU / GIẢ TƯỞNG'],
 'nguoi-mot-nha-2026': [['NGƯỜI','MỘT NHÀ'],'#4f6773','#1a2336','#ffd7a4',()=>`${circle(300,260,170,'#d6a273','opacity=".65"')}${p('M90 300 L300 125 510 300 V510H90Z','#233544')}${p('M65 310 L300 113 535 310','none','stroke="#dfad7c" stroke-width="8" stroke-linejoin="round"')}${rect(222,310,156,200,'#c48c63')}${person(265,425,1.05,'#24313c')}${person(335,430,.95,'#24313c')}${wave(530,'#1d293a')}`,'CHÍNH KỊCH / GIA ĐÌNH'],
 'khoi-nguyen-giang-sinh-2026': [['KHỞI NGUYÊN','GIÁNG SINH'],'#27304e','#131a32','#ffe2a0',()=>`${circle(300,210,156,'#e7b66d','opacity=".22"')}${p('M300 62 L314 150 400 169 314 185 300 271 286 185 200 169 286 150Z','#fff2b6')}${[80,130,190,410,470,520].map((x,i)=>rect(x,360+(i%2)*35,65,200,'#26344c')).join('')}${p('M100 495 L300 320 500 495 V555H100Z','#39485d')}${p('M0 560 Q300 490 600 560 V900H0Z','#202b43')}${person(300,490,.7,'#f4c17f')}`,'LỊCH SỬ / CHÍNH KỊCH'],
 'dune-phan-ba-2026': [['DUNE','PHẦN BA'],'#5d2740','#151326','#f9aa7a',()=>`${circle(300,245,182,'#ec7753')}${circle(330,225,158,'#342035')}${ring(300,245,197,'#e9a57d',2,.6)}${p('M0 460 L180 330 265 470 420 340 600 505V900H0Z','#723747')}${p('M0 530 Q160 430 600 535 V900H0Z','#44273b')}${person(300,470,1.12,'#211b2c')}${wave(560,'#302236')}`,'KHOA HỌC VIỄN TƯỞNG'],
 'nha-ba-toi-mot-phong-2026': [['NHÀ BA TÔI','MỘT PHÒNG'],'#b58752','#4b3e40','#fff0bc',()=>`${circle(300,250,185,'#e8c88a')}${rect(102,116,396,420,'#754f43')}${rect(120,134,360,384,'#b88961')}${rect(150,160,300,210,'#edc48a')}${line(300,160,300,370,'#754f43',12)}${line(150,265,450,265,'#754f43',12)}${person(250,420,1.35,'#503e40')}${person(345,445,.96,'#503e40')}${wave(550,'#584443')}`,'GIA ĐÌNH / HÀI'],
 'mickey-17': [['MICKEY','17'],'#24476a','#161e39','#9ce6e1',()=>`${circle(300,280,194,'#83b7cb','opacity=".2"')}${[168,145].map(r=>ring(300,280,r,'#94e0e4',2,.6)).join('')}${[[-110,.7],[0,1.3],[110,.7]].map(([x,s])=>`<g transform="translate(${300+x} 305) scale(${s})">${circle(0,-28,67,'#b1e3e1')}${circle(0,-28,54,'#26364d')}${p('M-67 40Q0 12 67 40L85 145H-85Z','#749db6')}${rect(-22,58,44,26,'#c4e9df','rx="5"')}${p('M-38 -55 Q0 -80 30 -55','none','stroke="#d3f2e9" stroke-width="7" stroke-linecap="round"')}</g>`).join('')}${wave(530,'#233750')}`,'KHOA HỌC VIỄN TƯỞNG'],
 'a-minecraft-movie': [['MỘT BỘ PHIM','MINECRAFT'],'#2f6556','#1f3641','#e0ec95',()=>`${circle(300,200,135,'#f4db8e')}${[[60,325,110],[170,260,125],[295,330,115],[410,245,130],[500,335,100]].map(([x,y,w])=>`${rect(x,y,w,260,'#46694f')}${p(`M${x} ${y} l${w/2} -36 l${w/2} 36 l-${w/2} 35Z`,'#a5bd68')}${p(`M${x+w} ${y} l0 260 l-${w/2} 30 l0 -255Z`,'#31554b')}`).join('')}${rect(253,292,94,94,'#d7ae80')}${rect(269,317,22,16,'#263b40')}${rect(310,317,22,16,'#263b40')}${rect(274,386,52,85,'#64b6ac')}${wave(550,'#26463f')}`,'PHIÊU LƯU / GIẢ TƯỞNG']
};
function render(m,i){
 const a=art[m.slug];if(!a)throw Error(`Missing artwork configuration: ${m.slug}`);
 const [lines,top,bottom,accent,illustration,genre]=a;
 const r=rand(927+i*127);
 const longest=Math.max(...lines.map(s=>[...s].length));
 const font=Math.min(lines.length===3?53:70, Math.floor(495/(longest*.66))); const leading=font*1.16;
 const base=690-(lines.length-1)*leading/2;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900" role="img" aria-label="${esc(m.title)} – ảnh minh họa demo">
<title>${esc(m.title)} – ảnh minh họa demo</title><defs><linearGradient id="bg" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${bottom}" stop-opacity="0"/><stop offset=".55" stop-color="${bottom}" stop-opacity=".98"/><stop offset="1" stop-color="${bottom}"/></linearGradient><radialGradient id="vignette"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs>
${rect(0,0,600,900,'url(#bg)')}${stars(r,70,accent)}${illustration()}${rect(0,0,600,900,'url(#vignette)')}${rect(0,470,600,430,'url(#fade)')}
${frame(22,22,556,856,accent)}
<g font-family="Arial, 'DejaVu Sans', sans-serif" text-anchor="middle"><text x="300" y="65" font-size="16" font-weight="700" letter-spacing="6" fill="#fff" opacity=".92">CINEVN · DEMO</text><text x="300" y="582" font-size="14" font-weight="700" letter-spacing="2" fill="${accent}">${esc(genre)}</text>${lines.map((s,n)=>`<text x="300" y="${(base+n*leading).toFixed(1)}" font-size="${font}" font-weight="800" letter-spacing=".8" fill="#fff8e9">${esc(s)}</text>`).join('')}<path d="M255 793H345" stroke="${accent}" stroke-width="2"/><text x="300" y="827" font-size="19" fill="${accent}">${esc(m.release_date.slice(0,4))} · ${m.duration_minutes} PHÚT · ${esc(m.age_rating)}</text><text x="300" y="856" font-size="10" letter-spacing="2.5" fill="#fff" opacity=".65">ẢNH MINH HỌA ĐỒ ÁN</text></g></svg>\n`;
}
// Validate every target before writing; never alter database or fixture.
const movies=fixture.movies;
const rendered=movies.map((m,i)=>{
 if(!/^[a-z0-9-]+$/.test(m.slug)||m.poster_url!==`/images/movies/${m.slug}.svg`)throw Error(`Unexpected poster URL: ${m.slug}`);
 return [m.slug,render(m,i)];
});
fs.mkdirSync(out,{recursive:true});
for(const [slug,svg] of rendered)fs.writeFileSync(path.join(out,`${slug}.svg`),svg,'utf8');
process.stdout.write(`Generated ${rendered.length} original demo posters in ${out}\n`);
