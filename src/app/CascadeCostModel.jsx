"use client";
import { useState, useMemo, useCallback } from "react";

// ═══════════════════════════════════════════════════════════════════════════════
// Infrastructure Cost & Hydraulic Model v3.1
// ═══════════════════════════════════════════════════════════════════════════════

const C = {
  navy:"#0a1628",navyLight:"#0f1d32",navyMid:"#132340",panelBg:"#0d1a2e",
  border:"#1a2d4a",borderLight:"#234068",
  accent:"#2d8cf0",accentLight:"#5ba8f5",accentGlow:"rgba(45,140,240,0.25)",
  silver:"#b8c5d6",silverLight:"#dce4ed",silverDark:"#7a8da3",chrome:"#e8edf3",
  textPrimary:"#e4eaf2",textSecondary:"#8899ae",textMuted:"#506070",
  gold:"#d4a853",goldDark:"#b8922e",
  teal:"#26c6b0",orange:"#e8823a",violet:"#8b6cf0",rose:"#e05688",
  green:"#3cb371",red:"#e04848",cyan:"#22d3ee",
};

// Q1 2025 Seattle $/LF — WSP Open Cut (Mid), calibrated from PNW comparables
// Source: Seattle Water Conceptual Cost Memo (WWSP, TCP, CSP, SPUD, EBMUD comps)
// Open cut includes appurtenances; Trenchless = open cut + $800-2500 premium
// Microtunnel/HDD from memo Tables 4-5 (Mid values, soft soil)
const PIPE_COSTS = {
  36:{openCut:1450,trenchless:2250,microtunnel:3200,hdd:1800},
  42:{openCut:2100,trenchless:3100,microtunnel:4200,hdd:2800},
  48:{openCut:3000,trenchless:4200,microtunnel:5500,hdd:3500},
  54:{openCut:3500,trenchless:4900,microtunnel:7500,hdd:4500},
  60:{openCut:4100,trenchless:5700,microtunnel:6500,hdd:4500},
  66:{openCut:4800,trenchless:6700,microtunnel:9000,hdd:6500},
  72:{openCut:5600,trenchless:7800,microtunnel:10500,hdd:7500},
  78:{openCut:6500,trenchless:9000,microtunnel:12000,hdd:8800},
  84:{openCut:7500,trenchless:10400,microtunnel:14000,hdd:10000},
  96:{openCut:9200,trenchless:12800,microtunnel:17000,hdd:12500},
};

const METHODS = ["openCut","trenchless","microtunnel","hdd"];
const ML = {openCut:"Open Cut",trenchless:"Trenchless",microtunnel:"Microtunnel",hdd:"HDD"};
const DIAMETERS = Object.keys(PIPE_COSTS).map(Number);

const fmt = n => { if(Math.abs(n)>=1e9) return `$${(n/1e9).toFixed(2)}B`; if(Math.abs(n)>=1e6) return `$${(n/1e6).toFixed(1)}M`; if(Math.abs(n)>=1e3) return `$${(n/1e3).toFixed(0)}K`; return `$${n.toFixed(0)}`; };
const fmtN = n => Math.round(n).toLocaleString("en-US");
const fmtD = n => `$${fmtN(n)}`;
const pctS = (n,d) => d>0?`${(n/d*100).toFixed(1)}%`:"—";
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;

// ─── Hydraulic Engine ───────────────────────────────────────────────────────
function hazenWilliams(Q_gpm, D_in, C_hw, L_ft) {
  if (Q_gpm<=0||D_in<=0||L_ft<=0) return 0;
  return 10.44 * L_ft * Math.pow(Q_gpm,1.852) / (Math.pow(C_hw,1.852) * Math.pow(D_in,4.8704));
}

function calcVelocity(Q_gpm, D_in) {
  const Q_cfs = Q_gpm / 448.831;
  const A = Math.PI * Math.pow(D_in/24,2);
  return A>0 ? Q_cfs/A : 0;
}

// Minor loss: hm = K * V² / (2g)
function minorLoss(K_total, V_fps) {
  return K_total * Math.pow(V_fps,2) / (2*32.174);
}

const APPURTENANCE_COSTS = {
  carv:{label:"Combination Air Release Valve",unitCost:45000},
  blowoff:{label:"Blow-Off Assembly",unitCost:35000},
  isolation:{label:"Butterfly Valve (Isolation)",unitCost:65000},
  flowControl:{label:"Flow Control Valve Station",unitCost:180000},
  cathodic:{label:"Cathodic Protection Station",unitCost:28000},
};

// ─── Persistence (no-op for demo) ───────────────────────────────────────────
async function saveState() { return false; }
async function loadState() { return null; }

// ─── UI ─────────────────────────────────────────────────────────────────────
const font = "'Barlow',sans-serif";
const mono = "'IBM Plex Mono',monospace";

// HYBRID SLIDER + DIRECT INPUT
const Sl = ({label,value,onChange,min,max,step,suffix,note,precision}) => {
  const [editMode,setEditMode] = useState(false);
  const [draft,setDraft] = useState(String(value));
  const prec = precision !== undefined ? precision : (step < 1 ? 1 : 0);

  const commitDraft = () => {
    const n = parseFloat(draft);
    if (!isNaN(n)) {
      const clamped = Math.min(max, Math.max(min, n));
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(String(value));
    }
    setEditMode(false);
  };

  return (
    <div style={{marginBottom:14}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:11,color:C.silverDark,marginBottom:3,fontFamily:font}}>
        <span>{label}</span>
        {editMode ? (
          <input
            autoFocus
            type="text"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={e => { if(e.key==="Enter") commitDraft(); if(e.key==="Escape"){setDraft(String(value));setEditMode(false)} }}
            style={{width:80,background:C.navy,border:`1px solid ${C.accent}`,color:C.accent,padding:"1px 6px",borderRadius:3,fontFamily:mono,fontSize:12,fontWeight:700,textAlign:"right",outline:"none"}}
          />
        ) : (
          <span
            onClick={() => {setDraft(String(value));setEditMode(true)}}
            style={{color:C.silverLight,fontFamily:mono,fontWeight:600,fontSize:12,cursor:"pointer",padding:"1px 4px",borderRadius:3,border:`1px solid transparent`,transition:"all 0.15s"}}
            onMouseEnter={e => e.target.style.borderColor=C.border}
            onMouseLeave={e => e.target.style.borderColor="transparent"}
            title="Click to type exact value"
          >
            {prec > 0 ? Number(value).toFixed(prec) : value}{suffix||""}
          </span>
        )}
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))} style={{width:"100%"}} />
      {note && <div style={{fontSize:8,color:C.textMuted,marginTop:1}}>{note}</div>}
    </div>
  );
};

const Tgl = ({label,checked,onChange}) => (
  <label style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",fontSize:11,color:C.silver,marginBottom:6,fontFamily:font}}>
    <div onClick={onChange} style={{width:34,height:18,borderRadius:9,background:checked?C.accent:C.navyMid,border:`1px solid ${checked?C.accent:C.border}`,position:"relative",transition:"all 0.2s",flexShrink:0}}>
      <div style={{width:12,height:12,borderRadius:6,background:checked?"#fff":C.silverDark,position:"absolute",top:2,left:checked?18:2,transition:"left 0.2s"}} />
    </div>{label}
  </label>
);

const Sec = ({children,icon,right}) => (
  <div style={{fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:2.5,color:C.accent,marginBottom:12,marginTop:20,fontFamily:font,display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:`1px solid ${C.border}`,paddingBottom:8}}>
    <span>{icon && <span style={{marginRight:8,fontSize:12,opacity:.7}}>{icon}</span>}{children}</span>{right}
  </div>
);

const NI = ({value,onChange,style,w}) => (
  <input type="number" value={value} onChange={e => onChange(Number(e.target.value))}
    style={{background:C.navy,border:`1px solid ${C.border}`,color:C.textPrimary,padding:"3px 6px",borderRadius:3,fontFamily:mono,fontSize:11,width:w||90,outline:"none",...style}} />
);

const Sel = ({value,onChange,options}) => (
  <select value={value} onChange={e => onChange(e.target.value)}
    style={{background:C.navy,border:`1px solid ${C.border}`,color:C.textPrimary,padding:"3px 6px",borderRadius:3,fontSize:10,outline:"none",cursor:"pointer"}}>
    {options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
  </select>
);

const EF = ({value,onChange,style}) => {
  const [editing,setEditing] = useState(false);
  const [d,setD] = useState(value);
  if(editing) return (
    <input autoFocus value={d}
      onChange={e => setD(e.target.value)}
      onBlur={() => {onChange(d);setEditing(false)}}
      onKeyDown={e => {if(e.key==="Enter"){onChange(d);setEditing(false)}if(e.key==="Escape")setEditing(false)}}
      style={{background:C.navy,border:`1px solid ${C.accent}`,color:C.textPrimary,padding:"2px 6px",borderRadius:3,fontFamily:"inherit",fontSize:"inherit",outline:"none",width:"100%",...style}} />
  );
  return <span onClick={() => {setD(value);setEditing(true)}} style={{cursor:"pointer",borderBottom:`1px dashed ${C.border}`,...style}} title="Click to edit">{value}</span>;
};

const AddBtn = ({onClick,label}) => <button onClick={onClick} style={{width:"100%",padding:7,background:C.navyMid,border:`1px dashed ${C.border}`,color:C.silverDark,borderRadius:4,cursor:"pointer",fontSize:10,fontFamily:font,letterSpacing:1}}>+ {label}</button>;
const DelBtn = ({onClick}) => <button onClick={onClick} style={{background:"none",border:"none",color:C.red,cursor:"pointer",fontSize:14,padding:"0 4px",opacity:.5,lineHeight:1}}>×</button>;

// ─── Charts ─────────────────────────────────────────────────────────────────
const HBar = ({data,mx}) => {
  const m = mx || Math.max(...data.map(d => d.value))*1.15 || 1;
  return (
    <div style={{display:"flex",flexDirection:"column",gap:10}}>
      {data.map((d,i) => (
        <div key={i}>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:C.silverDark,marginBottom:3,fontFamily:font}}>
            <span>{d.label}</span>
            <span style={{fontFamily:mono,color:C.silverLight,fontWeight:500}}>{fmt(d.value)}</span>
          </div>
          <div style={{height:18,background:C.navy,borderRadius:2,overflow:"hidden",border:`1px solid ${C.navyMid}`}}>
            <div style={{height:"100%",borderRadius:2,width:`${Math.max(1,(d.value/m)*100)}%`,background:d.color||`linear-gradient(90deg,${C.accent},${C.accentLight})`,transition:"width .5s ease"}} />
          </div>
        </div>
      ))}
    </div>
  );
};

const Donut = ({segs,total,center,size=180}) => {
  const sw=28, r=(size-sw)/2, ci=2*Math.PI*r;
  let offset=0;
  return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center"}}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={C.navyMid} strokeWidth={sw} />
        {segs.map((s,i) => {
          const p = total>0 ? s.value/total : 0;
          const d = ci*p;
          const o = offset;
          offset += p;
          return <circle key={i} cx={size/2} cy={size/2} r={r} fill="none" stroke={s.color} strokeWidth={sw} strokeDasharray={`${d} ${ci-d}`} strokeDashoffset={-ci*o} style={{transition:"all .5s"}} />;
        })}
        <text x={size/2} y={size/2-8} textAnchor="middle" fill={C.chrome} fontSize="14" fontWeight="700" fontFamily={mono}>{fmt(total)}</text>
        <text x={size/2} y={size/2+10} textAnchor="middle" fill={C.textMuted} fontSize="9" fontFamily={font}>{center}</text>
      </svg>
      <div style={{display:"flex",flexWrap:"wrap",gap:"4px 12px",marginTop:10,justifyContent:"center"}}>
        {segs.filter(s => s.value>0).map((s,i) => (
          <div key={i} style={{display:"flex",alignItems:"center",gap:4,fontSize:9,color:C.silverDark}}>
            <div style={{width:8,height:8,borderRadius:2,background:s.color,flexShrink:0}} />{s.label}
          </div>
        ))}
      </div>
    </div>
  );
};

const Waterfall = ({data}) => {
  const mx = Math.max(...data.map(d => d.cumulative||d.value)) || 1;
  return (
    <div style={{position:"relative",height:320,padding:"10px 0 50px 70px"}}>
      {[0,.25,.5,.75,1].map(p => (
        <div key={p} style={{position:"absolute",left:60,right:10,bottom:50+240*p,borderTop:`1px solid ${p===0?C.border:C.navyMid}`,fontSize:9,color:C.textMuted,fontFamily:mono}}>
          <span style={{position:"absolute",left:-65,top:-7}}>{fmt(mx*p)}</span>
        </div>
      ))}
      <div style={{display:"flex",alignItems:"flex-end",height:240,gap:2,position:"relative"}}>
        {data.map((d,i) => {
          const h = Math.max(2,(d.value/mx)*230);
          const bot = d.isTotal ? 0 : Math.max(0,((d.cumulative-d.value)/mx)*230);
          return (
            <div key={i} style={{display:"flex",flexDirection:"column",alignItems:"center",flex:1,position:"relative",height:"100%"}}>
              <div style={{position:"absolute",bottom:bot+h+4,fontSize:8,color:C.silverDark,fontFamily:mono,whiteSpace:"nowrap",fontWeight:600}}>{fmt(d.value)}</div>
              <div style={{position:"absolute",bottom:bot,width:"70%",maxWidth:52,height:h,borderRadius:"2px 2px 0 0",background:d.isTotal?`linear-gradient(180deg,${C.gold},${C.goldDark})`:d.color||`linear-gradient(180deg,${C.accent},${C.accentLight})`,boxShadow:d.isTotal?`0 0 16px rgba(212,168,83,.3)`:`0 0 8px ${C.accentGlow}`,transition:"all .4s ease"}} />
              <div style={{position:"absolute",bottom:-44,fontSize:8,color:C.textMuted,transform:"rotate(-40deg)",transformOrigin:"top left",whiteSpace:"nowrap",fontFamily:font,width:90}}>{d.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── HGL + Pressure Profile Chart ───────────────────────────────────────────
const ProfileChart = ({points, tankElev, tankElevRange, showPressure}) => {
  if(!points||points.length<2) return null;
  const w=640, h=showPressure?340:240, pad={t:30,r:40,b:50,l:60};
  const chartH = showPressure ? 140 : (h-pad.t-pad.b);
  const pressH = showPressure ? 100 : 0;
  const pw = w-pad.l-pad.r;
  const maxX = Math.max(...points.map(p => p.x));

  // HGL/Ground scales
  const allY = [...points.map(p => p.hgl),...points.map(p => p.ground),tankElev||0,tankElevRange?.[1]||0];
  const minY = Math.min(...allY.filter(v => v>0))*0.92;
  const maxY = Math.max(...allY)*1.05;
  const sx = x => (x/maxX)*pw+pad.l;
  const sy = y => pad.t + chartH - ((y-minY)/(maxY-minY))*chartH;

  // Pressure scale (psi)
  const pressures = points.map(p => (p.hgl - p.ground)/2.31);
  const maxP = Math.max(...pressures)*1.1;
  const minP = Math.min(0,Math.min(...pressures));
  const pressTop = pad.t + chartH + 30;
  const sp = p => pressTop + pressH - ((p-minP)/(maxP-minP))*pressH;

  const hglPath = points.map((p,i) => `${i===0?"M":"L"}${sx(p.x).toFixed(1)},${sy(p.hgl).toFixed(1)}`).join(" ");
  const groundPath = points.map((p,i) => `${i===0?"M":"L"}${sx(p.x).toFixed(1)},${sy(p.ground).toFixed(1)}`).join(" ");
  const pressPath = points.map((p,i) => {
    const psi = (p.hgl-p.ground)/2.31;
    return `${i===0?"M":"L"}${sx(p.x).toFixed(1)},${sp(psi).toFixed(1)}`;
  }).join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{width:"100%",maxWidth:w}}>
      <defs>
        <linearGradient id="hglGr" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor={C.accent} /><stop offset="100%" stopColor={C.cyan} /></linearGradient>
        <linearGradient id="prGr" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor={C.green} /><stop offset="100%" stopColor={C.teal} /></linearGradient>
      </defs>

      {/* HGL/Ground grid */}
      {[0,.25,.5,.75,1].map(p => {
        const yv = minY+(maxY-minY)*p;
        const yp = sy(yv);
        return (
          <g key={`g${p}`}>
            <line x1={pad.l} x2={w-pad.r} y1={yp} y2={yp} stroke={C.navyMid} strokeWidth=".5" />
            <text x={pad.l-5} y={yp+3} textAnchor="end" fill={C.textMuted} fontSize="8" fontFamily={mono}>{Math.round(yv)}'</text>
          </g>
        );
      })}

      {/* X axis labels */}
      {[0,.25,.5,.75,1].map(p => {
        const xv = sx(maxX*p);
        return (
          <g key={`x${p}`}>
            <text x={xv} y={pad.t+chartH+14} textAnchor="middle" fill={C.textMuted} fontSize="8" fontFamily={mono}>
              {(maxX*p/5280).toFixed(1)} mi
            </text>
          </g>
        );
      })}

      {/* Ground profile fill */}
      <path d={`${groundPath} L${sx(maxX).toFixed(1)},${sy(minY).toFixed(1)} L${sx(0).toFixed(1)},${sy(minY).toFixed(1)} Z`} fill={C.navyMid} opacity=".4" />
      {/* Ground line */}
      <path d={groundPath} fill="none" stroke={C.silverDark} strokeWidth="1.5" strokeDasharray="4,3" opacity=".6" />
      {/* HGL line */}
      <path d={hglPath} fill="none" stroke="url(#hglGr)" strokeWidth="2.5" />

      {/* Tank WSE range */}
      {tankElevRange && (
        <rect x={sx(maxX)-20} y={sy(tankElevRange[1])} width={40}
          height={Math.max(1, sy(tankElevRange[0])-sy(tankElevRange[1]))}
          fill={C.teal} opacity=".2" rx="3" />
      )}
      {tankElev && <line x1={sx(maxX)-25} x2={sx(maxX)+25} y1={sy(tankElev)} y2={sy(tankElev)} stroke={C.teal} strokeWidth="2" />}

      {/* Labels */}
      <text x={pad.l} y={pad.t-10} fill={C.accent} fontSize="9" fontFamily={font} fontWeight="600">HGL &amp; Ground Profile (ft)</text>
      <text x={w-pad.r} y={pad.t-10} textAnchor="end" fill={C.teal} fontSize="8" fontFamily={font}>Tank WSE Range</text>

      {/* Start/End markers */}
      <circle cx={sx(0)} cy={sy(points[0].hgl)} r="4" fill={C.accent} />
      <circle cx={sx(maxX)} cy={sy(points[points.length-1].hgl)} r="4" fill={C.cyan} />
      <text x={sx(0)+6} y={sy(points[0].hgl)-8} fill={C.accent} fontSize="8" fontFamily={mono}>{Math.round(points[0].hgl)}'</text>
      <text x={sx(maxX)-6} y={sy(points[points.length-1].hgl)-8} textAnchor="end" fill={C.cyan} fontSize="8" fontFamily={mono}>{Math.round(points[points.length-1].hgl)}'</text>

      {/* PRESSURE PROFILE */}
      {showPressure && (
        <g>
          <line x1={pad.l} x2={w-pad.r} y1={pressTop-5} y2={pressTop-5} stroke={C.border} strokeWidth="1" />
          <text x={pad.l} y={pressTop-12} fill={C.green} fontSize="9" fontFamily={font} fontWeight="600">Pressure Profile (psi)</text>

          {/* Pressure grid */}
          {[0,.5,1].map(p => {
            const pv = minP+(maxP-minP)*p;
            const yp = sp(pv);
            return (
              <g key={`p${p}`}>
                <line x1={pad.l} x2={w-pad.r} y1={yp} y2={yp} stroke={C.navyMid} strokeWidth=".5" />
                <text x={pad.l-5} y={yp+3} textAnchor="end" fill={C.textMuted} fontSize="7" fontFamily={mono}>{Math.round(pv)}</text>
              </g>
            );
          })}

          {/* Pressure line */}
          <path d={pressPath} fill="none" stroke="url(#prGr)" strokeWidth="2" />

          {/* Min/max pressure labels */}
          <text x={w-pad.r+5} y={sp(Math.max(...pressures))+3} fill={C.green} fontSize="7" fontFamily={mono}>{Math.round(Math.max(...pressures))} psi</text>
          <text x={w-pad.r+5} y={sp(Math.min(...pressures))+3} fill={C.orange} fontSize="7" fontFamily={mono}>{Math.round(Math.min(...pressures))} psi</text>
        </g>
      )}
    </svg>
  );
};

const Tornado = ({items,baseline}) => {
  const ms = Math.max(...items.map(i => Math.max(Math.abs(i.low-baseline),Math.abs(i.high-baseline))),1);
  return (
    <div style={{display:"flex",flexDirection:"column",gap:12}}>
      <div style={{textAlign:"center",fontSize:9,color:C.textMuted,fontFamily:mono}}>◆ Baseline: {fmt(baseline)}</div>
      {items.map((it,i) => {
        const lD = it.low-baseline, hD = it.high-baseline;
        return (
          <div key={i}>
            <div style={{fontSize:10,color:C.silverDark,marginBottom:3,fontFamily:font}}>{it.label}</div>
            <div style={{position:"relative",height:22,background:C.navy,borderRadius:3,border:`1px solid ${C.navyMid}`}}>
              <div style={{position:"absolute",left:"50%",top:0,bottom:0,width:1,background:C.border}} />
              {lD<0 && <div style={{position:"absolute",right:"50%",top:3,bottom:3,width:`${Math.abs(lD/ms)*45}%`,borderRadius:2,background:`linear-gradient(90deg,${C.green},${C.teal})`}} />}
              {hD>0 && <div style={{position:"absolute",left:"50%",top:3,bottom:3,width:`${(hD/ms)*45}%`,borderRadius:2,background:`linear-gradient(90deg,${C.red},${C.rose})`}} />}
              <span style={{position:"absolute",left:6,top:4,fontSize:9,color:C.green,fontFamily:mono}}>{fmt(it.low)}</span>
              <span style={{position:"absolute",right:6,top:4,fontSize:9,color:C.red,fontFamily:mono}}>{fmt(it.high)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════════════════════════════════════
export default function BlueLineV3() {
  const [projectName,setProjectName] = useState("Cascade Water Supply Program");
  const [projectSub,setProjectSub] = useState("Tacoma → Bellevue Transmission System");
  const [diameter,setDiameter] = useState(66);
  const [pipelineLength,setPipelineLength] = useState(19);
  const [openCutPct,setOpenCutPct] = useState(75);
  const [costEscalation,setCostEscalation] = useState(5);
  const [midpointYear,setMidpointYear] = useState(2029);
  const [siteWorkPct,setSiteWorkPct] = useState(5);
  const [twinPipe,setTwinPipe] = useState(false);
  const [twinDiameter,setTwinDiameter] = useState(54);

  // Appurtenances
  const [carvPerMile,setCarvPerMile] = useState(4);
  const [blowoffPerMile,setBlowoffPerMile] = useState(2);
  const [isoValvePerMile,setIsoValvePerMile] = useState(2);
  const [flowControlCount,setFlowControlCount] = useState(3);
  const [cathodicPerMile,setCathodicPerMile] = useState(1);
  const [carvCost,setCarvCost] = useState(45000);
  const [blowoffCost,setBlowoffCost] = useState(35000);
  const [isoValveCost,setIsoValveCost] = useState(65000);
  const [flowControlCost,setFlowControlCost] = useState(180000);
  const [cathodicCost,setCathodicCost] = useState(28000);

  // Hydraulics
  const [startHGL,setStartHGL] = useState(520);
  const [hazenC,setHazenC] = useState(140);
  const [designFlow,setDesignFlow] = useState(80);
  const [minPressure,setMinPressure] = useState(20);

  // Minor loss K-factors per mile
  const [kButterflyPerMile,setKButterflyPerMile] = useState(2); // count per mile
  const [kButterflyK,setKButterflyK] = useState(0.3); // K per valve
  const [kBendPerMile,setKBendPerMile] = useState(3);
  const [kBendK,setKBendK] = useState(0.25);
  const [kTeePerMile,setKTeePerMile] = useState(0.5);
  const [kTeeK,setKTeeK] = useState(1.0);
  const [kEntryExit,setKEntryExit] = useState(1.5); // total for pipeline entry+exit
  const [kMiscPerMile,setKMiscPerMile] = useState(0.5); // catch-all K per mile

  // Elevation profile — editable stations
  const [elevProfile,setElevProfile] = useState([
    {station:0, elev:200, label:"Tacoma Supply Point"},
    {station:2, elev:180, label:"Puyallup Valley"},
    {station:5, elev:160, label:"Green River Valley"},
    {station:8, elev:220, label:"Auburn Plateau"},
    {station:11, elev:280, label:"Kent Highlands"},
    {station:14, elev:240, label:"Renton Depression"},
    {station:17, elev:320, label:"Newcastle Ridge"},
    {station:19, elev:350, label:"Bellevue Terminal"},
  ]);

  const updateElev = (idx,field,val) => {
    setElevProfile(p => p.map((e,i) => i===idx ? {...e,[field]:val} : e));
  };

  // Infrastructure lists
  const [crossings,setCrossings] = useState([
    {id:uid(),name:"Puyallup River",method:"microtunnel",length:1200,diameter:66,enabled:true},
    {id:uid(),name:"Green River",method:"hdd",length:800,diameter:66,enabled:true},
    {id:uid(),name:"I-5 / Rail Corridor",method:"microtunnel",length:600,diameter:66,enabled:true},
    {id:uid(),name:"SR-167",method:"trenchless",length:400,diameter:66,enabled:true},
    {id:uid(),name:"I-405",method:"microtunnel",length:500,diameter:66,enabled:true},
    {id:uid(),name:"Minor Creek Crossings (3)",method:"trenchless",length:900,diameter:66,enabled:true},
  ]);
  // Storage — Q1 2025 Seattle, $/gal mid (buried prestressed concrete, seismic)
  // 10 MG: ~$2.65/gal (extrapolated from memo V^-0.15 curve)
  // 5 MG: ~$2.90/gal; AG Steel 5MG: ~$1.60/gal
  const [tanks,setTanks] = useState([
    {id:uid(),name:"Primary Terminal Reservoir (Buried PC)",volume_MG:10,unitCost:2.65,enabled:true},
    {id:uid(),name:"Secondary Equalizing Tank (AG Steel)",volume_MG:5,unitCost:1.60,enabled:true},
  ]);
  const [pumpStations,setPumpStations] = useState([
    {id:uid(),name:"Main Transmission Booster PS",capacity_MGD:60,cost:45000000,phase:2,enabled:true},
    {id:uid(),name:"High Service Zone PS",capacity_MGD:20,cost:18000000,phase:2,enabled:true},
    {id:uid(),name:"Future Expansion PS",capacity_MGD:30,cost:28000000,phase:3,enabled:true},
  ]);
  const [customItems,setCustomItems] = useState([
    {id:uid(),name:"SCADA & Telemetry",cost:4500000,phase:1,enabled:true},
    {id:uid(),name:"Meter Stations (3)",cost:6000000,phase:1,enabled:true},
  ]);
  const [softCosts,setSoftCosts] = useState([
    {id:uid(),name:"Design & Engineering",pct:12,basis:"construction",fixed:null},
    {id:uid(),name:"CM / Inspection",pct:8,basis:"construction",fixed:null},
    {id:uid(),name:"Environmental & Permitting",pct:3,basis:"construction",fixed:null},
    {id:uid(),name:"Land / ROW Acquisition",pct:null,basis:null,fixed:35000000},
    {id:uid(),name:"Public Outreach",pct:null,basis:null,fixed:8000000},
    {id:uid(),name:"Program Management",pct:5,basis:"total",fixed:null},
    {id:uid(),name:"Legal & Administrative",pct:2,basis:"construction",fixed:null},
    {id:uid(),name:"Owner's Reserve",pct:3,basis:"total",fixed:null},
    {id:uid(),name:"Contingency",pct:30,basis:"construction",fixed:null},
  ]);

  const [showFin,setShowFin] = useState(true);
  const [bondRate,setBondRate] = useState(4.5);
  const [bondTerm,setBondTerm] = useState(30);
  const [issuancePct,setIssuancePct] = useState(1.5);
  const [capIntYrs,setCapIntYrs] = useState(3);

  const [activeTab,setActiveTab] = useState("overview");

  const uL = set => (id,f,v) => set(p => p.map(x => x.id===id?{...x,[f]:v}:x));
  const uCr=uL(setCrossings),uTk=uL(setTanks),uPs=uL(setPumpStations),uCi=uL(setCustomItems),uSc=uL(setSoftCosts);

  // ═══════════════════════════════════════════════════════════════════════════
  // CALCULATION ENGINE
  // ═══════════════════════════════════════════════════════════════════════════
  const calc = useMemo(() => {
    const totalLF = pipelineLength*5280;
    const costs = PIPE_COSTS[diameter]||PIPE_COSTS[66];
    const trenchlessPctV = 100-openCutPct;
    const crossingLF = crossings.filter(c => c.enabled).reduce((s,c) => s+c.length,0);
    const mainlineLF = Math.max(0,totalLF-crossingLF);

    const openCutCost = mainlineLF*(openCutPct/100)*costs.openCut;
    const trenchlessCost = mainlineLF*(trenchlessPctV/100)*costs.trenchless;
    const mainlineCost = openCutCost+trenchlessCost;

    let twinCost = 0;
    if(twinPipe) {
      const tc = PIPE_COSTS[twinDiameter]||PIPE_COSTS[54];
      twinCost = mainlineLF*(openCutPct/100)*tc.openCut*0.85 + mainlineLF*(trenchlessPctV/100)*tc.trenchless*0.9;
    }

    const crossingsCost = crossings.filter(c => c.enabled).reduce((s,c) => {
      const cc = PIPE_COSTS[c.diameter]||PIPE_COSTS[66];
      return s + c.length*(cc[c.method]||cc.microtunnel);
    },0);
    let twinCrossingsCost = 0;
    if(twinPipe) { twinCrossingsCost = crossings.filter(c => c.enabled).reduce((s,c) => { const cc=PIPE_COSTS[twinDiameter]||PIPE_COSTS[54]; return s+c.length*(cc[c.method]||cc.microtunnel)*0.9; },0); }

    const miles = pipelineLength;
    const mult = twinPipe ? 2 : 1;
    const appurtDetail = {
      carv:{count:Math.ceil(carvPerMile*miles*mult),unitCost:carvCost},
      blowoff:{count:Math.ceil(blowoffPerMile*miles*mult),unitCost:blowoffCost},
      isolation:{count:Math.ceil(isoValvePerMile*miles*mult),unitCost:isoValveCost},
      flowControl:{count:flowControlCount,unitCost:flowControlCost},
      cathodic:{count:Math.ceil(cathodicPerMile*miles),unitCost:cathodicCost},
    };
    const appurtCost = Object.values(appurtDetail).reduce((s,a) => s+a.count*a.unitCost,0);

    const tanksCost = tanks.filter(t => t.enabled).reduce((s,t) => s+t.volume_MG*1000000*t.unitCost,0);
    const siteWork = (mainlineCost+twinCost+crossingsCost+twinCrossingsCost)*(siteWorkPct/100);
    const customCost = customItems.filter(c => c.enabled).reduce((s,c) => s+c.cost,0);

    const phase1 = mainlineCost+twinCost+crossingsCost+twinCrossingsCost+tanksCost+appurtCost+siteWork+customCost;
    const phase2 = pumpStations.filter(p => p.enabled&&p.phase===2).reduce((s,p) => s+p.cost,0);
    const phase3 = pumpStations.filter(p => p.enabled&&p.phase===3).reduce((s,p) => s+p.cost,0);
    const totalConst = phase1+phase2+phase3;

    const yrs = midpointYear-2025;
    const escFactor = Math.pow(1+costEscalation/100,yrs);
    const escConst = totalConst*escFactor;
    const escAdder = escConst-totalConst;

    const sc = {};
    let softOnC=0, softFixed=0;
    softCosts.forEach(s => { if(s.fixed){sc[s.id]=s.fixed;softFixed+=s.fixed}else if(s.basis==="construction"&&s.pct){sc[s.id]=escConst*(s.pct/100);softOnC+=sc[s.id]} });
    const sub = escConst+softOnC+softFixed;
    let progPct = 0;
    softCosts.forEach(s => { if(s.pct&&s.basis==="total"){const c=sub*(s.pct/100)/(1-s.pct/100);sc[s.id]=c;progPct+=c} });
    const totalSoft = softOnC+softFixed+progPct;
    const totalProgram = sub+progPct;

    // Financing
    const issCost = totalProgram*(issuancePct/100);
    const capInt = totalProgram*(bondRate/100)*capIntYrs*0.5;
    const bondSize = totalProgram+issCost+capInt;
    const mr = bondRate/100/12, np = bondTerm*12;
    const mp = mr>0 ? bondSize*mr/(1-Math.pow(1+mr,-np)) : bondSize/np;
    const annDS = mp*12, totalDS = annDS*bondTerm, totalInt = totalDS-bondSize;

    // ─── HYDRAULICS with minor losses ─────────────────────────────────────
    const Q_gpm = designFlow * 694.44;
    const L_ft = totalLF;

    // Minor losses K per mile
    const K_per_mile = (kButterflyPerMile*kButterflyK) + (kBendPerMile*kBendK) + (kTeePerMile*kTeeK) + kMiscPerMile;
    const K_total = K_per_mile * pipelineLength + kEntryExit;

    // Single pipe
    const hf_friction = hazenWilliams(Q_gpm,diameter,hazenC,L_ft);
    const v1 = calcVelocity(Q_gpm,diameter);
    const hf_minor = minorLoss(K_total, v1);
    const hf1_total = hf_friction + hf_minor;
    const endHGL1 = startHGL - hf1_total;

    // Twin pipe
    let hf_twin_friction=0, hf_twin_minor=0, hf_twin_total=0, v_twin1=0, v_twin2=0, endHGL_twin=0, Q_each1=0, Q_each2=0;
    if(twinPipe) {
      const k1 = Math.pow(diameter,4.8704/1.852);
      const k2 = Math.pow(twinDiameter,4.8704/1.852);
      const ratio = k1/(k1+k2);
      Q_each1 = Q_gpm*ratio;
      Q_each2 = Q_gpm*(1-ratio);
      hf_twin_friction = hazenWilliams(Q_each1,diameter,hazenC,L_ft);
      v_twin1 = calcVelocity(Q_each1,diameter);
      v_twin2 = calcVelocity(Q_each2,twinDiameter);
      // Minor losses on each pipe with their respective velocities
      const hm1 = minorLoss(K_total, v_twin1);
      const hm2 = minorLoss(K_total, v_twin2);
      hf_twin_minor = Math.max(hm1, hm2); // parallel: worst case
      hf_twin_total = hf_twin_friction + hf_twin_minor;
      endHGL_twin = startHGL - hf_twin_total;
    }

    const activeHF = twinPipe ? hf_twin_total : hf1_total;
    const activeFriction = twinPipe ? hf_twin_friction : hf_friction;
    const activeMinor = twinPipe ? hf_twin_minor : hf_minor;
    const totalMinorLoss = twinPipe ? hf_twin_minor : hf_minor;
    const totalHeadloss = activeHF;
    const activeEndHGL = twinPipe ? endHGL_twin : endHGL1;
    const activeV = twinPipe ? v_twin1 : v1;

    // Sort elevation profile by station
    const sortedElev = [...elevProfile].sort((a,b) => a.station-b.station);
    const lastStation = sortedElev.length>0 ? sortedElev[sortedElev.length-1] : {elev:350};

    // Tank WSE
    const groundAtEnd = lastStation.elev;
    const minTankWSE = groundAtEnd + minPressure*2.31;
    const maxTankWSE = activeEndHGL;
    const recommendedTankWSE = Math.min(maxTankWSE, minTankWSE+50);

    // HGL profile with interpolated ground
    const nPts = 40;
    const hglPoints = [];
    for(let i=0; i<=nPts; i++) {
      const frac = i/nPts;
      const sta_mi = frac*pipelineLength;
      const x = frac*L_ft;
      const segHL = activeHF*frac;
      const hgl = startHGL - segHL;

      // Interpolate ground elevation from profile
      let ground = sortedElev[0]?.elev || 200;
      for(let j=0; j<sortedElev.length-1; j++) {
        if(sta_mi >= sortedElev[j].station && sta_mi <= sortedElev[j+1].station) {
          const t = (sta_mi - sortedElev[j].station) / (sortedElev[j+1].station - sortedElev[j].station);
          ground = sortedElev[j].elev + t*(sortedElev[j+1].elev - sortedElev[j].elev);
          break;
        }
        if(sta_mi > sortedElev[sortedElev.length-1].station) ground = sortedElev[sortedElev.length-1].elev;
      }
      const pressure_psi = (hgl - ground) / 2.31;
      hglPoints.push({x, hgl, ground, pressure_psi, station_mi:sta_mi});
    }

    return {
      totalLF,mainlineLF,crossingLF,costs,trenchlessPct:trenchlessPctV,
      openCutCost,trenchlessCost,mainlineCost,twinCost,crossingsCost,twinCrossingsCost,
      appurtDetail,appurtCost,tanksCost,siteWork,customCost,
      phase1,phase2,phase3,totalConst,escFactor,escAdder,escConst,
      sc,totalSoft,totalProgram,
      issCost,capInt,bondSize,annDS,totalDS,totalInt,
      Q_gpm, hf_friction,hf_minor,hf1_total, v1, endHGL1,
      hf_twin_friction,hf_twin_minor,hf_twin_total,v_twin1,v_twin2,endHGL_twin,Q_each1,Q_each2,
      K_per_mile, K_total, activeHF,activeFriction,activeMinor,totalMinorLoss,totalHeadloss,
      activeEndHGL,activeV,
      minTankWSE,maxTankWSE,recommendedTankWSE,hglPoints,groundAtEnd,
    };
  },[diameter,pipelineLength,openCutPct,crossings,tanks,pumpStations,customItems,softCosts,costEscalation,midpointYear,siteWorkPct,twinPipe,twinDiameter,carvPerMile,blowoffPerMile,isoValvePerMile,flowControlCount,cathodicPerMile,carvCost,blowoffCost,isoValveCost,flowControlCost,cathodicCost,startHGL,hazenC,designFlow,minPressure,kButterflyPerMile,kButterflyK,kBendPerMile,kBendK,kTeePerMile,kTeeK,kEntryExit,kMiscPerMile,elevProfile,bondRate,bondTerm,issuancePct,capIntYrs]);

  const waterfallData = useMemo(() => {
    let cum=0;
    const add = (l,v,c) => { if(v<=0) return null; cum+=v; return {label:l,value:v,cumulative:cum,color:c}; };
    const items = [
      add("Pipeline",calc.mainlineCost,`linear-gradient(180deg,${C.accent},${C.accentLight})`),
      twinPipe && add("Twin Pipe",calc.twinCost,`linear-gradient(180deg,${C.cyan},#1aa8c8)`),
      add("Crossings",calc.crossingsCost+calc.twinCrossingsCost,`linear-gradient(180deg,${C.violet},#6d4fd0)`),
      add("Appurtenances",calc.appurtCost,`linear-gradient(180deg,#4a90c8,#2870a8)`),
      add("Site Work",calc.siteWork,`linear-gradient(180deg,${C.silverDark},#5a7090)`),
      add("Storage",calc.tanksCost,`linear-gradient(180deg,${C.teal},#1a9a88)`),
      add("Custom",calc.customCost,`linear-gradient(180deg,#5080a0,#3a6888)`),
      add("Phase 2",calc.phase2,`linear-gradient(180deg,${C.orange},#c06828)`),
      add("Phase 3",calc.phase3,`linear-gradient(180deg,#c06828,#a05020)`),
      add("Escalation",calc.escAdder,`linear-gradient(180deg,${C.rose},#c04070)`),
    ].filter(Boolean);
    softCosts.forEach(s => {const v=calc.sc[s.id]; if(v>0) items.push(add(s.name,v,`linear-gradient(180deg,#506878,#3a5060)`));});
    items.push({label:"TOTAL",value:calc.totalProgram,isTotal:true,cumulative:calc.totalProgram});
    return items.filter(Boolean);
  },[calc,softCosts,twinPipe]);

  const tabs = [
    {id:"overview",label:"Overview"},{id:"pipeline",label:"Pipeline"},
    {id:"hydraulics",label:"Hydraulics"},{id:"crossings",label:"Crossings"},
    {id:"facilities",label:"Facilities"},{id:"custom",label:"Custom"},
    {id:"program",label:"Program Costs"},{id:"financing",label:"Financing"},
  ];

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div style={{fontFamily:font,background:C.navy,color:C.textPrimary,minHeight:"100vh"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Barlow:wght@300;400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap');
        input[type=range]{-webkit-appearance:none;background:${C.navyMid};border-radius:3px;outline:none;height:5px;cursor:pointer}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:7px;background:${C.accent};cursor:pointer;box-shadow:0 0 8px ${C.accentGlow}}
        input[type=number]:focus,select:focus{border-color:${C.accent}!important}
        *{box-sizing:border-box}::-webkit-scrollbar{width:5px}::-webkit-scrollbar-track{background:${C.navy}}::-webkit-scrollbar-thumb{background:${C.navyMid};border-radius:3px}
      `}</style>

      {/* HEADER */}
      <div style={{background:`linear-gradient(135deg,${C.navy} 0%,#0e1f3a 40%,${C.navy} 100%)`,borderBottom:`1px solid ${C.border}`,padding:"14px 24px",position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",left:0,right:0,top:"50%",height:1,background:`linear-gradient(90deg,transparent,${C.accent},transparent)`,opacity:.3}} />
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:12,position:"relative"}}>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:4}}>
              <div style={{width:30,height:30,borderRadius:"50%",border:`2px solid ${C.accent}`,display:"flex",alignItems:"center",justifyContent:"center",background:`radial-gradient(circle,${C.navyMid},${C.navy})`,boxShadow:`0 0 12px ${C.accentGlow}`}}>
                <div style={{width:12,height:12,borderRadius:"50%",border:`1.5px solid ${C.silverDark}`,position:"relative",overflow:"hidden"}}><div style={{position:"absolute",bottom:0,left:0,right:0,height:6,background:`linear-gradient(180deg,${C.accent}40,${C.accent})`,borderRadius:"0 0 50% 50%"}} /></div>
              </div>
              <div>
                <div style={{fontSize:13,fontWeight:800,letterSpacing:2,color:C.chrome}}>TRANSMISSION</div>
                <div style={{fontSize:7,fontWeight:600,letterSpacing:3,color:C.accent,textTransform:"uppercase"}}>Cost & Hydraulic Model</div>
              </div>
            </div>
            <div style={{marginLeft:40}}>
              <div style={{fontSize:13,fontWeight:600,color:C.silverLight}}><EF value={projectName} onChange={setProjectName} /></div>
              <div style={{fontSize:10,color:C.textMuted,marginTop:1,fontStyle:"italic"}}><EF value={projectSub} onChange={setProjectSub} /></div>
            </div>
          </div>
          <div style={{display:"flex",gap:14,flexWrap:"wrap",background:C.panelBg,borderRadius:8,padding:"10px 14px",border:`1px solid ${C.border}`}}>
            {[
              {l:"Total Program",v:fmt(calc.totalProgram),c:C.gold,big:true},
              {l:"Construction",v:fmt(calc.escConst),c:C.accent},
              {l:"Total Headloss",v:`${calc.activeHF.toFixed(1)} ft`,c:C.cyan},
              {l:"End HGL",v:`${calc.activeEndHGL.toFixed(0)} ft`,c:C.teal},
              {l:"Velocity",v:`${calc.activeV.toFixed(1)} fps`,c:calc.activeV>8?C.red:calc.activeV>6?C.orange:C.green},
            ].map((k,i) => (
              <div key={i} style={{textAlign:"center"}}>
                <div style={{fontSize:7,color:C.textMuted,textTransform:"uppercase",letterSpacing:1.5,marginBottom:2}}>{k.l}</div>
                <div style={{fontSize:k.big?18:13,fontWeight:700,fontFamily:mono,color:k.c}}>{k.v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* TABS */}
      <div style={{display:"flex",gap:0,borderBottom:`1px solid ${C.border}`,background:C.panelBg,overflowX:"auto"}}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)} style={{padding:"9px 13px",border:"none",cursor:"pointer",background:activeTab===t.id?C.navyMid:"transparent",color:activeTab===t.id?C.accent:C.textMuted,fontSize:10,fontWeight:600,fontFamily:font,borderBottom:activeTab===t.id?`2px solid ${C.accent}`:"2px solid transparent",transition:"all .2s",whiteSpace:"nowrap"}}>{t.label}</button>
        ))}
      </div>

      {/* MAIN */}
      <div style={{display:"flex",minHeight:"calc(100vh - 155px)",flexWrap:"wrap"}}>
        {/* LEFT */}
        <div style={{width:340,flexShrink:0,padding:14,background:C.panelBg,borderRight:`1px solid ${C.border}`,overflowY:"auto",maxHeight:"calc(100vh - 155px)"}}>

          {activeTab==="overview" && <>
            <Sec icon="◈">Key Parameters</Sec>
            <Sl label="Diameter (Primary)" value={diameter} onChange={setDiameter} min={36} max={96} step={6} suffix={'"'} />
            <Sl label="Pipeline Length" value={pipelineLength} onChange={setPipelineLength} min={10} max={30} step={0.5} suffix=" mi" precision={1} />
            <Sl label="Open Cut %" value={openCutPct} onChange={setOpenCutPct} min={40} max={95} step={5} suffix="%" />
            <Sl label="Design Flow" value={designFlow} onChange={setDesignFlow} min={10} max={250} step={1} suffix=" MGD" />
            <Sl label="Start HGL" value={startHGL} onChange={setStartHGL} min={200} max={900} step={1} suffix=" ft" />
            <Sl label="Escalation" value={costEscalation} onChange={setCostEscalation} min={2} max={12} step={0.5} suffix="% / yr" precision={1} />
            <Sl label="Midpoint Year" value={midpointYear} onChange={setMidpointYear} min={2027} max={2036} step={1} />
            <Tgl label="Twin Pipe Configuration" checked={twinPipe} onChange={() => setTwinPipe(!twinPipe)} />
            {twinPipe && <Sl label="Twin Diameter" value={twinDiameter} onChange={setTwinDiameter} min={36} max={84} step={6} suffix={'"'} />}
          </>}

          {activeTab==="pipeline" && <>
            <Sec icon="━">Pipeline</Sec>
            <Sl label="Diameter" value={diameter} onChange={setDiameter} min={36} max={96} step={6} suffix={'"'} />
            <Sl label="Length" value={pipelineLength} onChange={setPipelineLength} min={10} max={30} step={0.5} suffix=" mi" precision={1} />
            <Sl label="Open Cut %" value={openCutPct} onChange={setOpenCutPct} min={40} max={95} step={5} suffix="%" />
            <Sl label="Site Work %" value={siteWorkPct} onChange={setSiteWorkPct} min={2} max={12} step={1} suffix="%" />
            <Tgl label="Twin Pipe" checked={twinPipe} onChange={() => setTwinPipe(!twinPipe)} />
            {twinPipe && <Sl label="Twin Dia" value={twinDiameter} onChange={setTwinDiameter} min={36} max={84} step={6} suffix={'"'} />}
            <Sec icon="🔧">Appurtenances / Mile</Sec>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
              {[["CARVs",carvPerMile,setCarvPerMile,carvCost,setCarvCost],["Blow-Offs",blowoffPerMile,setBlowoffPerMile,blowoffCost,setBlowoffCost],["Isolation Vlv",isoValvePerMile,setIsoValvePerMile,isoValveCost,setIsoValveCost],["Cathodic",cathodicPerMile,setCathodicPerMile,cathodicCost,setCathodicCost]].map(([l,cnt,sC,cost,sK]) => (
                <div key={l} style={{background:C.navy,borderRadius:4,padding:6,border:`1px solid ${C.border}`}}>
                  <div style={{fontSize:9,color:C.silverDark,fontWeight:600,marginBottom:3}}>{l}</div>
                  <div style={{display:"flex",gap:4}}><div><div style={{fontSize:7,color:C.textMuted}}>#/mi</div><NI value={cnt} onChange={sC} w={42} /></div><div><div style={{fontSize:7,color:C.textMuted}}>$/ea</div><NI value={cost} onChange={sK} w={65} /></div></div>
                  <div style={{fontSize:8,color:C.accent,fontFamily:mono,marginTop:3}}>{Math.ceil(cnt*pipelineLength*(twinPipe?2:1))} ea = {fmt(Math.ceil(cnt*pipelineLength*(twinPipe?2:1))*cost)}</div>
                </div>
              ))}
            </div>
            <div style={{background:C.navy,borderRadius:4,padding:6,border:`1px solid ${C.border}`,marginTop:6}}>
              <div style={{fontSize:9,color:C.silverDark,fontWeight:600,marginBottom:3}}>Flow Control Stations</div>
              <div style={{display:"flex",gap:4}}><div><div style={{fontSize:7,color:C.textMuted}}>Qty</div><NI value={flowControlCount} onChange={setFlowControlCount} w={42} /></div><div><div style={{fontSize:7,color:C.textMuted}}>$/ea</div><NI value={flowControlCost} onChange={setFlowControlCost} w={75} /></div></div>
            </div>
            <div style={{marginTop:8,padding:6,background:C.navy,borderRadius:4,border:`1px solid ${C.accent}30`,fontSize:10,color:C.accent,fontWeight:700}}>Total Appurtenances: {fmt(calc.appurtCost)}</div>
          </>}

          {activeTab==="hydraulics" && <>
            <Sec icon="〰">Hydraulic Parameters</Sec>
            <Sl label="Start HGL" value={startHGL} onChange={setStartHGL} min={200} max={900} step={1} suffix=" ft" />
            <Sl label="Hazen-Williams C" value={hazenC} onChange={setHazenC} min={100} max={150} step={1} note="140=new DIP, 120=aged, 130=PVC" />
            <Sl label="Design Flow" value={designFlow} onChange={setDesignFlow} min={10} max={250} step={1} suffix=" MGD" />
            <Sl label="Min Terminal Pressure" value={minPressure} onChange={setMinPressure} min={5} max={80} step={1} suffix=" psi" />

            <Sec icon="⚡">Minor Losses (K-factors)</Sec>
            <div style={{fontSize:8,color:C.textMuted,marginBottom:8}}>Enter avg count per mile and K per fitting. Total K = Σ(count/mi × K) × miles + entry/exit.</div>
            {[
              ["Butterfly Valves",kButterflyPerMile,setKButterflyPerMile,kButterflyK,setKButterflyK],
              ["Bends (avg)",kBendPerMile,setKBendPerMile,kBendK,setKBendK],
              ["Tees / Branches",kTeePerMile,setKTeePerMile,kTeeK,setKTeeK],
            ].map(([l,cnt,sC,k,sK]) => (
              <div key={l} style={{display:"flex",gap:6,alignItems:"center",marginBottom:6}}>
                <span style={{fontSize:10,color:C.silverDark,width:100,flexShrink:0}}>{l}</span>
                <div><div style={{fontSize:7,color:C.textMuted}}>#/mi</div><NI value={cnt} onChange={sC} w={50} /></div>
                <div><div style={{fontSize:7,color:C.textMuted}}>K</div><NI value={k} onChange={sK} w={50} /></div>
              </div>
            ))}
            <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:6}}>
              <span style={{fontSize:10,color:C.silverDark,width:100,flexShrink:0}}>Misc K/mi</span>
              <NI value={kMiscPerMile} onChange={setKMiscPerMile} w={50} />
            </div>
            <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:8}}>
              <span style={{fontSize:10,color:C.silverDark,width:100,flexShrink:0}}>Entry + Exit K</span>
              <NI value={kEntryExit} onChange={setKEntryExit} w={50} />
            </div>
            <div style={{padding:6,background:C.navy,borderRadius:4,border:`1px solid ${C.border}`,fontSize:10,color:C.silverDark,fontFamily:mono,lineHeight:1.8}}>
              K/mile: {calc.K_per_mile.toFixed(2)} · Total K: {calc.K_total.toFixed(1)}<br />
              Minor loss: <span style={{color:C.orange}}>{calc.activeMinor.toFixed(1)} ft</span> · Friction: <span style={{color:C.accent}}>{calc.activeFriction.toFixed(1)} ft</span>
            </div>

            <Sec icon="📐">Elevation Profile</Sec>
            <div style={{fontSize:8,color:C.textMuted,marginBottom:6}}>Enter stations (miles from start) and ground elevations. HGL and pressure will be interpolated.</div>
            <div style={{maxHeight:280,overflowY:"auto"}}>
              {elevProfile.map((ep,idx) => (
                <div key={idx} style={{display:"flex",gap:4,alignItems:"center",marginBottom:4}}>
                  <div style={{width:45}}><div style={{fontSize:7,color:C.textMuted}}>Sta (mi)</div><NI value={ep.station} onChange={v => updateElev(idx,"station",v)} w={42} /></div>
                  <div style={{width:55}}><div style={{fontSize:7,color:C.textMuted}}>Elev (ft)</div><NI value={ep.elev} onChange={v => updateElev(idx,"elev",v)} w={52} /></div>
                  <div style={{flex:1}}><div style={{fontSize:7,color:C.textMuted}}>Label</div><input value={ep.label||""} onChange={e => updateElev(idx,"label",e.target.value)} style={{background:C.navy,border:`1px solid ${C.border}`,color:C.textPrimary,padding:"3px 4px",borderRadius:3,fontSize:9,width:"100%",outline:"none"}} /></div>
                  <DelBtn onClick={() => setElevProfile(p => p.filter((_,i) => i!==idx))} />
                </div>
              ))}
            </div>
            <AddBtn label="Add Station" onClick={() => setElevProfile(p => [...p,{station:pipelineLength,elev:300,label:""}])} />
          </>}

          {activeTab==="crossings" && <>
            <Sec icon="⋈">Crossings</Sec>
            {crossings.map(c => (
              <div key={c.id} style={{marginBottom:8,padding:8,background:C.navy,borderRadius:4,border:`1px solid ${C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Tgl label={<EF value={c.name} onChange={v => uCr(c.id,"name",v)} style={{fontSize:11,fontWeight:600}} />} checked={c.enabled} onChange={() => uCr(c.id,"enabled",!c.enabled)} /><DelBtn onClick={() => setCrossings(p => p.filter(x => x.id!==c.id))} /></div>
                {c.enabled && <div style={{display:"flex",gap:5,marginTop:6,flexWrap:"wrap"}}><div><div style={{fontSize:7,color:C.textMuted}}>LF</div><NI value={c.length} onChange={v => uCr(c.id,"length",v)} w={65} /></div><div><div style={{fontSize:7,color:C.textMuted}}>Method</div><Sel value={c.method} onChange={v => uCr(c.id,"method",v)} options={METHODS.map(m => ({v:m,l:ML[m]}))} /></div><div><div style={{fontSize:7,color:C.textMuted}}>Dia</div><Sel value={c.diameter} onChange={v => uCr(c.id,"diameter",Number(v))} options={DIAMETERS.map(d => ({v:d,l:`${d}"`}))} /></div></div>}
              </div>
            ))}
            <AddBtn label="Add Crossing" onClick={() => setCrossings(p => [...p,{id:uid(),name:"New Crossing",method:"trenchless",length:400,diameter,enabled:true}])} />
          </>}

          {activeTab==="facilities" && <>
            <Sec icon="▤">Storage</Sec>
            {tanks.map(t => (
              <div key={t.id} style={{marginBottom:8,padding:8,background:C.navy,borderRadius:4,border:`1px solid ${C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Tgl label={<EF value={t.name} onChange={v => uTk(t.id,"name",v)} style={{fontSize:11,fontWeight:600}} />} checked={t.enabled} onChange={() => uTk(t.id,"enabled",!t.enabled)} /><DelBtn onClick={() => setTanks(p => p.filter(x => x.id!==t.id))} /></div>
                {t.enabled && <div style={{display:"flex",gap:6,marginTop:6}}><div><div style={{fontSize:7,color:C.textMuted}}>MG</div><NI value={t.volume_MG} onChange={v => uTk(t.id,"volume_MG",v)} /></div><div><div style={{fontSize:7,color:C.textMuted}}>$/gal</div><NI value={t.unitCost} onChange={v => uTk(t.id,"unitCost",v)} w={70} /></div><div style={{fontSize:9,color:C.accent,fontFamily:mono,alignSelf:"flex-end"}}>{fmt(t.volume_MG*1000000*t.unitCost)}</div></div>}
              </div>
            ))}
            <AddBtn label="Add Tank" onClick={() => setTanks(p => [...p,{id:uid(),name:"New Tank",volume_MG:5,unitCost:2.40,enabled:true}])} />
            <Sec icon="⚡">Pump Stations</Sec>
            {pumpStations.map(p => (
              <div key={p.id} style={{marginBottom:8,padding:8,background:C.navy,borderRadius:4,border:`1px solid ${C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Tgl label={<EF value={p.name} onChange={v => uPs(p.id,"name",v)} style={{fontSize:11,fontWeight:600}} />} checked={p.enabled} onChange={() => uPs(p.id,"enabled",!p.enabled)} /><DelBtn onClick={() => setPumpStations(prev => prev.filter(x => x.id!==p.id))} /></div>
                {p.enabled && <div style={{display:"flex",gap:5,marginTop:6,flexWrap:"wrap"}}><div><div style={{fontSize:7,color:C.textMuted}}>MGD</div><NI value={p.capacity_MGD} onChange={v => uPs(p.id,"capacity_MGD",v)} /></div><div><div style={{fontSize:7,color:C.textMuted}}>Cost $</div><NI value={p.cost} onChange={v => uPs(p.id,"cost",v)} w={115} /></div><div><div style={{fontSize:7,color:C.textMuted}}>Ph</div><Sel value={p.phase} onChange={v => uPs(p.id,"phase",Number(v))} options={[{v:1,l:"1"},{v:2,l:"2"},{v:3,l:"3"}]} /></div></div>}
              </div>
            ))}
            <AddBtn label="Add PS" onClick={() => setPumpStations(p => [...p,{id:uid(),name:"New PS",capacity_MGD:10,cost:15000000,phase:2,enabled:true}])} />
          </>}

          {activeTab==="custom" && <>
            <Sec icon="✦">Custom Items</Sec>
            {customItems.map(c => (
              <div key={c.id} style={{marginBottom:8,padding:8,background:C.navy,borderRadius:4,border:`1px solid ${C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Tgl label={<EF value={c.name} onChange={v => uCi(c.id,"name",v)} style={{fontSize:11,fontWeight:600}} />} checked={c.enabled} onChange={() => uCi(c.id,"enabled",!c.enabled)} /><DelBtn onClick={() => setCustomItems(p => p.filter(x => x.id!==c.id))} /></div>
                {c.enabled && <div style={{display:"flex",gap:6,marginTop:6}}><div><div style={{fontSize:7,color:C.textMuted}}>Cost $</div><NI value={c.cost} onChange={v => uCi(c.id,"cost",v)} w={120} /></div><div><div style={{fontSize:7,color:C.textMuted}}>Ph</div><Sel value={c.phase} onChange={v => uCi(c.id,"phase",Number(v))} options={[{v:1,l:"1"},{v:2,l:"2"},{v:3,l:"3"}]} /></div></div>}
              </div>
            ))}
            <AddBtn label="Add Item" onClick={() => setCustomItems(p => [...p,{id:uid(),name:"New Item",cost:5000000,phase:1,enabled:true}])} />
          </>}

          {activeTab==="program" && <>
            <Sec icon="%">Soft Costs</Sec>
            {softCosts.map(s => (
              <div key={s.id} style={{marginBottom:8,padding:8,background:C.navy,borderRadius:4,border:`1px solid ${C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
                  <EF value={s.name} onChange={v => uSc(s.id,"name",v)} style={{fontSize:11,fontWeight:600,color:C.silverLight}} />
                  <div style={{display:"flex",gap:4,alignItems:"center"}}><span style={{fontSize:9,color:C.accent,fontFamily:mono}}>{fmt(calc.sc[s.id]||0)}</span><DelBtn onClick={() => setSoftCosts(p => p.filter(x => x.id!==s.id))} /></div>
                </div>
                {s.fixed!==null ? <div style={{display:"flex",gap:6,alignItems:"center"}}><span style={{fontSize:8,color:C.textMuted}}>Fixed $</span><NI value={s.fixed} onChange={v => uSc(s.id,"fixed",v)} w={130} /></div>
                : <div style={{display:"flex",gap:6,alignItems:"center"}}><NI value={s.pct} onChange={v => uSc(s.id,"pct",v)} w={50} /><span style={{fontSize:8,color:C.textMuted}}>% of</span><Sel value={s.basis} onChange={v => uSc(s.id,"basis",v)} options={[{v:"construction",l:"Constr."},{v:"total",l:"Total"}]} /></div>}
              </div>
            ))}
            <div style={{display:"flex",gap:6}}><AddBtn label="% Cost" onClick={() => setSoftCosts(p => [...p,{id:uid(),name:"New %",pct:5,basis:"construction",fixed:null}])} /><AddBtn label="Fixed $" onClick={() => setSoftCosts(p => [...p,{id:uid(),name:"New Fixed",pct:null,basis:null,fixed:5000000}])} /></div>
            <Sec icon="↗">Escalation</Sec>
            <Sl label="Rate" value={costEscalation} onChange={setCostEscalation} min={2} max={12} step={0.5} suffix="%/yr" precision={1} />
            <Sl label="Midpoint" value={midpointYear} onChange={setMidpointYear} min={2027} max={2036} step={1} />
          </>}

          {activeTab==="financing" && <>
            <Sec icon="◎">Bond Parameters</Sec>
            <Tgl label="Include Financing" checked={showFin} onChange={() => setShowFin(!showFin)} />
            {showFin && <>
              <Sl label="Rate" value={bondRate} onChange={setBondRate} min={2} max={7} step={0.25} suffix="%" precision={2} />
              <Sl label="Term" value={bondTerm} onChange={setBondTerm} min={15} max={40} step={5} suffix=" yrs" />
              <Sl label="Issuance" value={issuancePct} onChange={setIssuancePct} min={0.5} max={3} step={0.25} suffix="%" precision={2} />
              <Sl label="Cap Interest" value={capIntYrs} onChange={setCapIntYrs} min={1} max={5} step={1} suffix=" yrs" />
            </>}
          </>}
        </div>

        {/* RIGHT */}
        <div style={{flex:1,padding:20,overflowY:"auto",maxHeight:"calc(100vh - 155px)",minWidth:380}}>
          {activeTab==="overview" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Cost Buildup</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`,marginBottom:20,overflowX:"auto"}}><Waterfall data={waterfallData} /></div>
            <div style={{display:"flex",gap:20,flexWrap:"wrap",marginBottom:20}}>
              <div style={{flex:"1 1 240px"}}>
                <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Distribution</h3>
                <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
                  <Donut segs={[{label:"Pipeline",value:calc.mainlineCost+calc.twinCost,color:C.accent},{label:"Crossings",value:calc.crossingsCost+calc.twinCrossingsCost,color:C.violet},{label:"Appurt.",value:calc.appurtCost,color:"#4a90c8"},{label:"Storage",value:calc.tanksCost,color:C.teal},{label:"Pumping",value:calc.phase2+calc.phase3,color:C.orange},{label:"Escalation",value:calc.escAdder,color:C.rose},{label:"Soft",value:calc.totalSoft,color:"#506878"}].filter(s => s.value>0)} total={calc.totalProgram} center="Total" />
                </div>
              </div>
              <div style={{flex:"1 1 320px"}}>
                <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Sensitivity</h3>
                <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
                  <Tornado items={[
                    {label:`Diameter (60" vs 72")`,low:calc.totalProgram*((PIPE_COSTS[60]?.openCut||1600)/(calc.costs.openCut)),high:calc.totalProgram*((PIPE_COSTS[72]?.openCut||2250)/(calc.costs.openCut))},
                    {label:"Length (16 vs 22 mi)",low:calc.totalProgram*(16/pipelineLength),high:calc.totalProgram*(22/pipelineLength)},
                    {label:"Escalation (3% vs 7%)",low:calc.totalProgram-calc.escAdder+calc.totalConst*(Math.pow(1.03,midpointYear-2025)-1),high:calc.totalProgram-calc.escAdder+calc.totalConst*(Math.pow(1.07,midpointYear-2025)-1)},
                  ].sort((a,b) => (b.high-b.low)-(a.high-a.low))} baseline={calc.totalProgram} />
                </div>
              </div>
            </div>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Phase Comparison</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <HBar data={[{label:"Phase 1",value:calc.phase1,color:`linear-gradient(90deg,${C.accent},${C.accentLight})`},{label:"Phase 2",value:calc.phase2,color:`linear-gradient(90deg,${C.orange},#c06828)`},{label:"Phase 3",value:calc.phase3,color:`linear-gradient(90deg,${C.violet},#6d4fd0)`},{label:"Escalation",value:calc.escAdder,color:`linear-gradient(90deg,${C.rose},#c04070)`},{label:"Soft Costs",value:calc.totalSoft,color:`linear-gradient(90deg,#506878,#3a5060)`}]} />
            </div>
          </>}

          {activeTab==="pipeline" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Unit Cost Matrix</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:12,border:`1px solid ${C.border}`,marginBottom:20,overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:10,fontFamily:mono}}>
                <thead><tr style={{borderBottom:`1px solid ${C.border}`}}><th style={{textAlign:"left",padding:"4px 6px",color:C.textMuted,fontFamily:font,fontWeight:600}}>Dia.</th>{METHODS.map(m => <th key={m} style={{textAlign:"right",padding:"4px 6px",color:C.textMuted,fontFamily:font,fontWeight:600}}>{ML[m]}</th>)}</tr></thead>
                <tbody>{DIAMETERS.map(d => {
                  const a = d===diameter;
                  return (
                    <tr key={d} style={{background:a?C.navyMid:"transparent",borderLeft:a?`3px solid ${C.accent}`:"3px solid transparent"}}>
                      <td style={{padding:"3px 6px",color:a?C.accent:C.silverDark,fontWeight:600}}>{d}"</td>
                      {METHODS.map(m => <td key={m} style={{textAlign:"right",padding:"3px 6px",color:a?C.silverLight:C.silverDark}}>{fmtD(PIPE_COSTS[d][m])}</td>)}
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Appurtenance Summary</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`,marginBottom:20}}>
              <HBar data={Object.entries(calc.appurtDetail).map(([k,a]) => ({label:`${APPURTENANCE_COSTS[k]?.label||k} (${a.count})`,value:a.count*a.unitCost,color:k==="carv"?`linear-gradient(90deg,${C.accent},${C.accentLight})`:k==="isolation"?`linear-gradient(90deg,${C.violet},#6d4fd0)`:`linear-gradient(90deg,#4a90c8,#2870a8)`}))} />
            </div>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Pipeline Breakdown</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <HBar data={[{label:`Open Cut (${openCutPct}%)`,value:calc.openCutCost,color:`linear-gradient(90deg,${C.accent},${C.accentLight})`},{label:`Trenchless (${calc.trenchlessPct}%)`,value:calc.trenchlessCost,color:`linear-gradient(90deg,#1a6fbf,${C.accent})`},twinPipe&&{label:`Twin (${twinDiameter}")`,value:calc.twinCost,color:`linear-gradient(90deg,${C.cyan},#1aa8c8)`},{label:"Crossings",value:calc.crossingsCost+calc.twinCrossingsCost,color:`linear-gradient(90deg,${C.violet},#6d4fd0)`},{label:"Appurt.",value:calc.appurtCost,color:`linear-gradient(90deg,#4a90c8,#2870a8)`},{label:"Site Work",value:calc.siteWork,color:`linear-gradient(90deg,${C.silverDark},#5a7090)`}].filter(Boolean)} />
            </div>
          </>}

          {activeTab==="hydraulics" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>HGL &amp; Pressure Profile — {twinPipe?`Twin (${diameter}"+${twinDiameter}")`:`${diameter}" Single`}</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`,marginBottom:20}}>
              <ProfileChart points={calc.hglPoints} tankElev={calc.recommendedTankWSE} tankElevRange={[calc.minTankWSE,calc.maxTankWSE]} showPressure={true} />
            </div>

            <div style={{display:"flex",gap:12,flexWrap:"wrap",marginBottom:20}}>
              {[
                {l:"Friction Loss",v:`${calc.activeFriction.toFixed(1)} ft`,c:C.accent,sub:`${(calc.activeFriction/pipelineLength).toFixed(1)} ft/mi`},
                {l:"Minor Losses",v:`${calc.activeMinor.toFixed(1)} ft`,c:C.orange,sub:`K=${calc.K_total.toFixed(1)}`},
                {l:"Total Headloss",v:`${calc.activeHF.toFixed(1)} ft`,c:C.cyan,sub:`${(calc.activeHF/(pipelineLength*5280)*1000).toFixed(2)} ft/1000ft`},
                {l:"End HGL",v:`${calc.activeEndHGL.toFixed(1)} ft`,c:C.teal,sub:`Start: ${startHGL} ft`},
                {l:"Velocity",v:`${calc.activeV.toFixed(2)} fps`,c:calc.activeV>8?C.red:calc.activeV>6?C.orange:C.green,sub:calc.activeV<3?"Low":calc.activeV<6?"Optimal":calc.activeV<8?"High":"Excessive"},
                {l:"Tank WSE Range",v:`${Math.round(calc.minTankWSE)}' – ${Math.round(calc.maxTankWSE)}'`,c:C.gold,sub:`Rec: ${Math.round(calc.recommendedTankWSE)}'`},
              ].map((k,i) => (
                <div key={i} style={{flex:"1 1 140px",background:C.panelBg,borderRadius:6,padding:12,border:`1px solid ${C.border}`}}>
                  <div style={{fontSize:8,color:C.textMuted,textTransform:"uppercase",letterSpacing:1,marginBottom:4}}>{k.l}</div>
                  <div style={{fontSize:18,fontWeight:700,fontFamily:mono,color:k.c}}>{k.v}</div>
                  <div style={{fontSize:9,color:C.silverDark,marginTop:2}}>{k.sub}</div>
                </div>
              ))}
            </div>

            {twinPipe && <>
              <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Single vs Twin Comparison</h3>
              <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`,marginBottom:20}}>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <div style={{padding:10,background:C.navy,borderRadius:6,border:`1px solid ${C.accent}30`}}>
                    <div style={{fontSize:10,fontWeight:700,color:C.accent,marginBottom:6}}>Single {diameter}"</div>
                    <div style={{fontSize:10,color:C.silverDark,lineHeight:2,fontFamily:mono}}>
                      <div>HL: {calc.hf1_total.toFixed(1)} ft ({calc.hf_friction.toFixed(1)}+{calc.hf_minor.toFixed(1)})</div>
                      <div>V: <span style={{color:calc.v1>8?C.red:C.silverLight}}>{calc.v1.toFixed(2)} fps</span></div>
                      <div>End HGL: {calc.endHGL1.toFixed(0)} ft</div>
                    </div>
                  </div>
                  <div style={{padding:10,background:C.navy,borderRadius:6,border:`1px solid ${C.cyan}30`}}>
                    <div style={{fontSize:10,fontWeight:700,color:C.cyan,marginBottom:6}}>Twin {diameter}"+{twinDiameter}"</div>
                    <div style={{fontSize:10,color:C.silverDark,lineHeight:2,fontFamily:mono}}>
                      <div>HL: {calc.hf_twin_total.toFixed(1)} ft ({calc.hf_twin_friction.toFixed(1)}+{calc.hf_twin_minor.toFixed(1)})</div>
                      <div>V1: {calc.v_twin1.toFixed(2)} · V2: {calc.v_twin2.toFixed(2)} fps</div>
                      <div>End HGL: {calc.endHGL_twin.toFixed(0)} ft</div>
                      <div style={{color:C.green}}>ΔHL: -{(calc.hf1_total-calc.hf_twin_total).toFixed(1)} ft ({((1-calc.hf_twin_total/calc.hf1_total)*100).toFixed(0)}%)</div>
                    </div>
                  </div>
                </div>
              </div>
            </>}

            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Capacity vs Diameter</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <HBar data={[48,54,60,66,72,78,84].map(d => {
                const hl = hazenWilliams(calc.Q_gpm,d,hazenC,pipelineLength*5280);
                const v = calcVelocity(calc.Q_gpm,d);
                const km = minorLoss(calc.K_total,v);
                const tot = hl+km;
                return {label:`${d}" — HL:${tot.toFixed(0)}ft V:${v.toFixed(1)}fps HGL:${(startHGL-tot).toFixed(0)}ft`,value:Math.max(0,startHGL-tot),color:d===diameter?`linear-gradient(90deg,${C.accent},${C.accentLight})`:`linear-gradient(90deg,#3a5868,#2a4858)`};
              })} mx={startHGL} />
            </div>
          </>}

          {activeTab==="crossings" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Crossing Costs</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <HBar data={crossings.filter(c => c.enabled).map(c => {const cc=PIPE_COSTS[c.diameter]||PIPE_COSTS[66]; return {label:`${c.name} (${c.length}LF · ${ML[c.method]})`,value:c.length*(cc[c.method]||0),color:c.method==="microtunnel"?`linear-gradient(90deg,${C.violet},#6d4fd0)`:c.method==="hdd"?`linear-gradient(90deg,#9070e0,${C.violet})`:`linear-gradient(90deg,#1a6fbf,${C.accent})`};})} />
            </div>
          </>}

          {activeTab==="facilities" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Facilities</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <HBar data={[...tanks.filter(t => t.enabled).map(t => ({label:`${t.name} (${t.volume_MG}MG @ $${t.unitCost}/gal)`,value:t.volume_MG*1000000*t.unitCost,color:`linear-gradient(90deg,${C.teal},#1a9a88)`})),...pumpStations.filter(p => p.enabled).map(p => ({label:`${p.name} (Ph${p.phase})`,value:p.cost,color:p.phase===2?`linear-gradient(90deg,${C.orange},#c06828)`:`linear-gradient(90deg,${C.violet},#6d4fd0)`}))]} />
            </div>
          </>}

          {activeTab==="custom" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Custom Items</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <HBar data={customItems.filter(c => c.enabled).map(c => ({label:c.name,value:c.cost,color:`linear-gradient(90deg,#4a90c8,#2870a8)`}))} />
            </div>
          </>}

          {activeTab==="program" && <>
            <h3 style={{fontSize:11,fontWeight:700,color:C.silverDark,marginBottom:12,letterSpacing:2,textTransform:"uppercase"}}>Program Costs</h3>
            <div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`,marginBottom:20}}>
              <HBar data={softCosts.filter(s => (calc.sc[s.id]||0)>0).sort((a,b) => (calc.sc[b.id]||0)-(calc.sc[a.id]||0)).map(s => ({label:s.name,value:calc.sc[s.id]||0,color:s.name.toLowerCase().includes("contingency")?`linear-gradient(90deg,${C.gold},${C.goldDark})`:`linear-gradient(90deg,#506878,#3a5060)`}))} />
            </div>
            <div style={{flex:"1 1 240px"}}><div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}>
              <Donut segs={[{label:"Construction",value:calc.escConst,color:C.accent},{label:"Soft",value:calc.totalSoft,color:"#506878"}]} total={calc.totalProgram} center="Total" />
              <div style={{textAlign:"center",marginTop:8,fontSize:10,color:C.textMuted}}>Soft = {pctS(calc.totalSoft,calc.totalProgram)}</div>
            </div></div>
          </>}

          {activeTab==="financing" && <>
            {showFin ? <>
              <div style={{display:"flex",gap:20,flexWrap:"wrap",marginBottom:20}}>
                <div style={{flex:"1 1 220px"}}><div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}><Donut segs={[{label:"Program",value:calc.totalProgram,color:C.accent},{label:"Issuance",value:calc.issCost,color:C.orange},{label:"Cap Int",value:calc.capInt,color:C.rose}]} total={calc.bondSize} center="Bond Size" /></div></div>
                <div style={{flex:"1 1 220px"}}><div style={{background:C.panelBg,borderRadius:8,padding:16,border:`1px solid ${C.border}`}}><Donut segs={[{label:"Principal",value:calc.bondSize,color:C.accent},{label:"Interest",value:calc.totalInt,color:C.orange}]} total={calc.totalDS} center="Total DS" /></div></div>
              </div>
              <div style={{background:C.panelBg,borderRadius:8,padding:14,border:`1px solid ${C.border}`,fontSize:11,color:C.silverDark,lineHeight:2.4,fontFamily:mono}}>
                {[["Annual DS",fmt(calc.annDS)],["Monthly",fmt(calc.annDS/12)],["Int/Princ",`${(calc.totalInt/calc.bondSize*100).toFixed(0)}%`],["Total Borrowing Cost",fmt(calc.totalInt)],["All-In",fmt(calc.totalDS)]].map(([l,v]) => <div key={l} style={{display:"flex",justifyContent:"space-between"}}><span style={{fontFamily:font}}>{l}</span><span style={{color:C.silverLight}}>{v}</span></div>)}
              </div>
            </> : <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:200,color:C.textMuted}}>Enable financing in left panel</div>}
          </>}
        </div>
      </div>

      {/* FOOTER */}
      <div style={{borderTop:`1px solid ${C.border}`,padding:"8px 24px",display:"flex",justifyContent:"space-between",background:C.panelBg}}>
        <div style={{fontSize:8,color:C.textMuted,fontFamily:mono}}>Opinion of Probable Cost · For Planning Purposes Only</div>
        <div style={{display:"flex",alignItems:"center",gap:6}}>
          <span style={{fontSize:7,color:C.textMuted,letterSpacing:1,textTransform:"uppercase"}}>Infrastructure Cost Model</span>
          <div style={{width:4,height:4,borderRadius:2,background:C.accent,boxShadow:`0 0 6px ${C.accentGlow}`}} />
          <span style={{fontSize:8,color:C.textMuted,fontFamily:mono}}>v3.2</span>
        </div>
      </div>
    </div>
  );
}
