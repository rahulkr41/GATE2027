
export const OFFICIAL_SYLLABUS = [
  { n:0, name:"General Aptitude", slug:"general-aptitude", color:"#64748b", ga:1, text:"15-mark GA section.", chapters:[
    { name:"Verbal Aptitude", slug:"verbal-aptitude", topics:["Basic English Grammar","Vocabulary & Idioms","Reading Comprehension","Narrative Sequencing"] },
    { name:"Quantitative Aptitude", slug:"quantitative-aptitude", topics:["Data Interpretation","Numerical Computation","Ratios & Percentages","Geometry & Mensuration","Elementary Statistics"] },
    { name:"Analytical & Spatial Aptitude", slug:"analytical-spatial-aptitude", topics:["Logic & Deduction","Analogy & Relations","Shape Transformation","Mirroring & Folding"] }
  ]},
  { n:1, name:"Engineering Mathematics", slug:"engineering-mathematics", color:"#2563eb", ga:0, text:"Linear Algebra, Calculus, ODE/PDE, Complex Variables, Probability.", chapters:[
    { name:"Linear Algebra", slug:"linear-algebra", topics:["Matrix Algebra","Systems of linear equations","Eigen values","Eigen vectors"] },
    { name:"Calculus", slug:"calculus", topics:["Mean value theorems","Definite and improper integrals","Partial derivatives","Maxima and minima","Multiple integrals","Fourier series","Vector identities","Line, surface & volume integrals","Stokes, Gauss & Green theorems"] },
    { name:"Differential Equations", slug:"differential-equations", topics:["First order ODEs","Higher order linear ODEs","Variation of parameters","Cauchy-Euler equations","Initial & boundary value problems","PDEs & separation of variables"] },
    { name:"Complex Variables", slug:"complex-variables", topics:["Analytic functions","Cauchy integral theorem & formula","Taylor & Laurent series","Residue theorem","Contour integrals"] },
    { name:"Probability and Statistics", slug:"probability-and-statistics", topics:["Sampling theorems","Conditional probability","Mean, median, mode & SD","Random variables","Poisson, Normal & Binomial distributions","Correlation & regression"] }
  ]},
  { n:2, name:"Electric Circuits", slug:"electric-circuits", color:"#0ea5e9", ga:0, text:"Elements, KCL/KVL, Theorems, Transients, SSS, Resonance, Two-Port, 3-Phase.", chapters:[
    { name:"Network Elements & Solution Methods", slug:"network-elements-solution", topics:["Ideal & dependent sources","R, L, C, M elements","KCL & KVL","Node & Mesh analysis","Star-delta transformation"] },
    { name:"Network Theorems", slug:"network-theorems", topics:["Thevenin theorem","Norton theorem","Superposition theorem","Maximum Power Transfer"] },
    { name:"Transient Response", slug:"transient-response", topics:["DC transient response (RC, RL, RLC)","AC transient response","Initial & final values"] },
    { name:"Sinusoidal Steady-State & Resonance", slug:"sinusoidal-steady-state-resonance", topics:["Sinusoidal steady-state analysis","Series & parallel resonance","Complex power & power factor","Balanced three phase circuits"] },
    { name:"Two Port Networks", slug:"two-port-networks", topics:["Z, Y, h, g & ABCD parameters","Interconnection of two-port networks"] }
  ]},
  { n:3, name:"Electromagnetic Fields", slug:"electromagnetic-fields", color:"#8b5cf6", ga:0, text:"Electrostatics, Magnetostatics, Faraday, Lorentz, Magnetic Circuits.", chapters:[
    { name:"Electrostatics", slug:"electrostatics", topics:["Coulomb law & Electric Field","Electric Flux Density & Gauss law","Divergence","Point, line, plane & spherical charges","Dielectric medium","Capacitance"] },
    { name:"Magnetostatics & Magnetic Circuits", slug:"magnetostatics-magnetic-circuits", topics:["Biot-Savart law","Ampere law & Curl","Lorentz force","MMF & Reluctance","Magnetic circuits"] },
    { name:"EM Induction & Inductance", slug:"em-induction-inductance", topics:["Faraday law","Self & mutual inductance"] }
  ]},
  { n:4, name:"Signals and Systems", slug:"signals-and-systems", color:"#06b6d4", ga:0, text:"CT/DT signals, LTI, Fourier, Sampling, Laplace, Z-transform, RMS.", chapters:[
    { name:"Signals & LTI Systems", slug:"signals-lti-systems", topics:["CT & DT signal representation","Shifting & scaling","LTI & causal systems","RMS & average value"] },
    { name:"Fourier Analysis & Sampling", slug:"fourier-analysis-sampling", topics:["CT & DT Fourier series","Sampling theorem","CTFT & DTFT applications"] },
    { name:"Laplace & Z Transforms", slug:"laplace-z-transforms", topics:["Laplace Transform & ROC","Z Transform & ROC"] }
  ]},
  { n:5, name:"Electrical Machines", slug:"electrical-machines", color:"#f59e0b", ga:0, text:"Transformers, DC, Induction, Synchronous Machines, Losses & Efficiency.", chapters:[
    { name:"Transformers", slug:"transformers", topics:["1-phase equivalent circuit & phasor","OC & SC tests","Regulation & efficiency","3-phase connections & vector groups","Auto-transformer"] },
    { name:"DC Machines", slug:"dc-machines", topics:["Electromechanical conversion","Separately excited, series & shunt","Motoring & generating characteristics","Speed control of DC motors"] },
    { name:"Induction Machines", slug:"induction-machines", topics:["3-ph induction principle & torque-speed","No-load & blocked-rotor tests","Equivalent circuit, starting & speed control","1-ph induction motor"] },
    { name:"Synchronous Machines & Losses", slug:"synchronous-machines", topics:["Cylindrical & salient pole machines","Regulation & parallel operation","Starting of synchronous motors","Losses & efficiency"] }
  ]},
  { n:6, name:"Power Systems", slug:"power-systems", color:"#ef4444", ga:0, text:"Generation, Transmission, Per-Unit, Load Flow, Faults, Protection, Stability.", chapters:[
    { name:"Generation, Transmission & Distribution", slug:"generation-transmission-distribution", topics:["Power generation concepts","AC & DC transmission","Transmission line models","Cables & insulators","Series & shunt compensation","Distribution & PF correction"] },
    { name:"Per-Unit, Load Flow & ELD", slug:"load-flow-economic-dispatch", topics:["Per-unit quantities","Bus admittance matrix (Y-bus)","Gauss-Seidel load flow","Newton-Raphson load flow","Economic load dispatch","Voltage & frequency control"] },
    { name:"Fault Analysis & Protection", slug:"fault-analysis-protection", topics:["Symmetrical components","Symmetrical & unsymmetrical faults","Over-current, differential, directional & distance relays","Circuit breakers"] },
    { name:"Power System Stability", slug:"power-system-stability", topics:["Stability concepts","Swing equation","Equal area criterion"] }
  ]},
  { n:7, name:"Control Systems", slug:"control-systems", color:"#10b981", ga:0, text:"Transfer Function, SFG, Time Response, Stability, Compensators, PID, State Space.", chapters:[
    { name:"Modelling & Time Response", slug:"modelling-time-response", topics:["Mathematical modelling & feedback","Transfer function","Block diagrams & SFG","Transient & steady-state analysis"] },
    { name:"Stability & Frequency Response", slug:"stability-frequency-response", topics:["Routh-Hurwitz criterion","Root loci","Nyquist criterion","Bode plots"] },
    { name:"Compensators & State Space", slug:"compensators-state-space", topics:["Lag, Lead & Lead-Lag compensators","P, PI & PID controllers","State space model","Solution of LTI state equations"] }
  ]},
  { n:8, name:"Electrical and Electronic Measurements", slug:"measurements", color:"#14b8a6", ga:0, text:"Bridges, Potentiometers, Meters, CT/PT, DVM, CRO, Errors.", chapters:[
    { name:"Bridges, Potentiometers & Errors", slug:"bridges-potentiometers-errors", topics:["AC & DC Bridges","Potentiometers","Error analysis"] },
    { name:"Meters & Instrument Transformers", slug:"meters-instrument-transformers", topics:["V, I, P, Energy & PF measurement","CT & PT"] },
    { name:"Digital & Electronic Measurement", slug:"digital-electronic-measurement", topics:["Digital voltmeters & multimeters","Phase, time & frequency","Oscilloscopes (CRO)"] }
  ]},
  { n:9, name:"Analog and Digital Electronics", slug:"analog-and-digital-electronics", color:"#ec4899", ga:0, text:"Diodes, Amplifiers, Op-Amps, Filters, Logic, MUX, ADC/DAC.", chapters:[
    { name:"Diode Circuits & Amplifiers", slug:"diode-circuits-amplifiers", topics:["Clipping, clamping & rectifiers","Biasing & frequency response","Oscillators & feedback"] },
    { name:"Op-Amps, Filters & Timers", slug:"opamps-filters-timers", topics:["Op-amp characteristics & apps","Sallen-Key & Butterworth filters","VCOs, timers & Schmitt triggers","Sample & hold circuits"] },
    { name:"Digital Electronics & Converters", slug:"digital-electronics-converters", topics:["Combinational logic","Sequential logic","MUX & DEMUX","ADC & DAC"] }
  ]},
  { n:10, name:"Power Electronics", slug:"power-electronics", color:"#f97316", ga:0, text:"Devices, DC-DC, Rectifiers, Harmonics, VSI/CSI, SPWM.", chapters:[
    { name:"Power Semiconductor Devices", slug:"power-semiconductor-devices", topics:["Thyristor, MOSFET, IGBT V-I","Firing & gating circuits"] },
    { name:"DC-DC Converters", slug:"dc-dc-converters", topics:["Buck converter","Boost converter","Buck-Boost converter"] },
    { name:"AC-DC Converters & Harmonics", slug:"ac-dc-converters-harmonics", topics:["1-ph & 3-ph uncontrolled rectifiers","Thyristor converters","Bidirectional VSC","Harmonics, PF & DF"] },
    { name:"Inverters & PWM", slug:"inverters-pwm", topics:["1-ph & 3-ph VSI","Current source inverters (CSI)","Sinusoidal PWM (SPWM)"] }
  ]}
];
export const slugify = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80);
export function calcMetrics(attempts) {
  const ans = attempts.filter(a => a.status === "correct" || a.status === "incorrect");
  const n = ans.length, ok = ans.filter(a => a.status === "correct").length;
  const acc = n ? (ok / n) * 100 : 0;
  const avgTime = n ? ans.reduce((s,a)=>s+Math.max(0,+a.time_taken_seconds||0),0)/n : 0;
  const timeEff = n ? ans.reduce((s,a)=>s+Math.min(100,(Math.max(1,+a.target_time_seconds||90)/Math.max(1,+a.time_taken_seconds||1))*100),0)/n : 0;
  const f = ans.filter(a=>(+a.attempt_number||1)===1);
  const fAcc = f.length ? (f.filter(a=>a.status==="correct").length/f.length)*100 : acc;
  const hDep = n ? (ans.filter(a=>(+a.hints_used||0)>0).length/n)*100 : 0;
  const hInd = 100 - hDep;
  return { totalAttempts:attempts.length, answeredAttempts:n, correctAttempts:ok, incorrectAttempts:n-ok, skippedAttempts:attempts.filter(a=>a.status==="skipped").length, accuracy:+acc.toFixed(1), timeEfficiency:+timeEff.toFixed(1), avgSolvingTimeSeconds:Math.round(avgTime), firstAttemptAccuracy:+fAcc.toFixed(1), hintDependency:+hDep.toFixed(1), hintIndependence:+hInd.toFixed(1), efficiencyScore:+(n?(acc*0.5+timeEff*0.25+fAcc*0.15+hInd*0.1):0).toFixed(1) };
}
export function extractOptionLabels(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return [];
  const out = [];
  for (const part of s.split(/\s+OR\s+|\s+AND\s+|\s*;\s*|\s*,\s*/i)) {
    const p = part.trim();
    const m = p.match(/^\(?([A-D])\)?(?:[).:\s-]|$)/i) || p.match(/^(?:option|opt|choice)\s*\(?([A-D])\)?(?:[).:\s-]|$)/i);
    if (m) out.push(m[1].toUpperCase());
  }
  return [...new Set(out)];
}
export function checkMatch(type, sel, cor, options = []) {
  const t = String(type || "MCQ").toUpperCase();
  const s = String(sel ?? "").trim(), c = String(cor ?? "").trim();
  if (!s || !c) return false;
  const compact = (x) => x.toLowerCase().replace(/\s+/g, "");
  if (compact(s) === compact(c)) return true;
  if (t === "MSQ") {
    const sl = extractOptionLabels(s).sort().join(","), cl = extractOptionLabels(c).sort().join(",");
    return Boolean(sl && cl && sl === cl);
  }
  if (t === "MCQ") {
    const sl = extractOptionLabels(s), cl = extractOptionLabels(c);
    if (sl.length === 1 && cl.length >= 1 && cl.includes(sl[0])) return true;
    if (Array.isArray(options) && options.length && sl.length === 1) {
      const po = options.find(o => String(o.label || "").toUpperCase() === sl[0]);
      if (po) {
        const nt = (x) => String(x || "").toLowerCase().replace(/^\(?[a-d]\)?[).:\s-]*/i, "").replace(/[\s$]+/g, "");
        if (nt(po.text) && nt(po.text) === nt(c)) return true;
      }
    }
    return false;
  }
  const cleanNum = (x) => parseFloat(String(x).replace(/[$,]/g, "").trim());
  const ns = cleanNum(s);
  for (const alt of c.split(/\s+OR\s+/i)) {
    const rng = alt.trim().match(/^(-?\d+(?:\.\d+)?)\s*(?:to|[-–—])\s*(-?\d+(?:\.\d+)?)$/i);
    if (rng && Number.isFinite(ns)) {
      const lo = Math.min(parseFloat(rng[1]), parseFloat(rng[2])), hi = Math.max(parseFloat(rng[1]), parseFloat(rng[2]));
      if (ns >= lo - 1e-6 && ns <= hi + 1e-6) return true;
    }
    const nc = cleanNum(alt);
    if (Number.isFinite(ns) && Number.isFinite(nc) && Math.abs(ns - nc) <= Math.max(0.02, Math.abs(nc) * 0.02)) return true;
  }
  return false;
}
export function gateMarks(type, marks, ok, answered) { return !answered ? 0 : ok ? +marks : type === "MCQ" ? (+marks === 2 ? -2/3 : -1/3) : 0; }
export function jaccard(a, b) {
  const tok = (x) => new Set(String(x).toLowerCase().replace(/[^a-z0-9]+/g," ").split(" ").filter(w=>w.length>2));
  const sa=tok(a), sb=tok(b); if(!sa.size||!sb.size) return 0;
  let i=0; for(const w of sa) if(sb.has(w)) i++;
  return i/(sa.size+sb.size-i);
}
export function sm2(q, reps, interval, ef) {
  q = Math.max(0, Math.min(5, Math.round(q)));
  if (q < 3) { reps = 0; interval = 1; } else { interval = reps===0?1:reps===1?3:Math.max(1,Math.round(interval*ef)); reps++; }
  ef = Math.max(1.3, +(ef + (0.1 - (5-q)*(0.08 + (5-q)*0.02))).toFixed(2));
  return { repetitions:reps, intervalDays:interval, easeFactor:ef, nextReviewDate:new Date(Date.now()+interval*86400000).toISOString().slice(0,10) };
}
