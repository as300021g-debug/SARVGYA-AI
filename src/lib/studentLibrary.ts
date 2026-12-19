export type StemCategory =
  | "All"
  | "Physics"
  | "Mathematics"
  | "Chemistry"
  | "Computer Science";

export interface FormulaEntry {
  id: string;
  title: string;
  category: Exclude<StemCategory, "All">;
  expression: string;
  units: string;
  variables: string;
  summary: string;
  practicePrompt: string;
}

export interface FlashcardItem {
  id: string;
  deck: string;
  front: string;
  back: string;
  hint: string;
}

export type FlashcardMasteryStatus = "known" | "review";

export const STEM_CATEGORIES: StemCategory[] = [
  "All",
  "Physics",
  "Mathematics",
  "Chemistry",
  "Computer Science",
];

export const STEM_FORMULA_LIBRARY: FormulaEntry[] = [
  {
    id: "phys-relativity",
    title: "Mass-Energy Equivalence (Full Momentum Form)",
    category: "Physics",
    expression: "E² = (pc)² + (m₀c²)²",
    units: "Joules (J) or eV",
    variables: "E: total energy, p: relativistic momentum, m₀: rest mass, c: speed of light",
    summary: "Relates relativistic total energy, rest mass, and momentum for massive and massless particles.",
    practicePrompt: "Derive and explain when E² = (pc)² + (m₀c²)² reduces to E = m₀c² and E = pc with a numerical example.",
  },
  {
    id: "phys-schrodinger",
    title: "Time-Independent Schrödinger Equation",
    category: "Physics",
    expression: "[-ħ²/(2m) ∇² + V(r)] ψ(r) = E ψ(r)",
    units: "Energy (J or eV)",
    variables: "ħ: reduced Planck constant, m: particle mass, V(r): potential, ψ: wavefunction",
    summary: "Determines stationary quantum energy eigenstates in a spatial potential well.",
    practicePrompt: "Solve the 1D infinite square well using the time-independent Schrödinger equation and compute the first 3 energy levels.",
  },
  {
    id: "phys-kinematics",
    title: "Universal Gravitation & Escape Velocity",
    category: "Physics",
    expression: "v_e = √(2GM / R)",
    units: "m/s",
    variables: "G: 6.674×10⁻¹¹ N·m²/kg², M: body mass, R: radial distance",
    summary: "Minimum initial speed needed to escape a spherical gravitational field without propulsion.",
    practicePrompt: "Compute Earth's escape velocity from v_e = √(2GM/R) step-by-step using M = 5.972×10²⁴ kg and R = 6.371×10⁶ m.",
  },
  {
    id: "phys-maxwell-faraday",
    title: "Faraday's Law of Electromagnetic Induction",
    category: "Physics",
    expression: "ε = -N · (dΦ_B / dt)",
    units: "Volts (V)",
    variables: "ε: induced EMF, N: coil turns, Φ_B: magnetic flux (B·A·cosθ)",
    summary: "Changing magnetic flux through a conducting loop induces an electromotive force opposing the change.",
    practicePrompt: "Calculate the induced EMF in a 200-turn coil of area 0.04 m² when B drops uniformly from 0.8 T to 0 T in 0.05 s.",
  },
  {
    id: "math-euler",
    title: "Euler's Formula & Complex Exponential",
    category: "Mathematics",
    expression: "e^(iθ) = cos(θ) + i·sin(θ)",
    units: "Dimensionless (θ in radians)",
    variables: "e: Euler's number, i: √(-1), θ: angle in radians",
    summary: "Bridges complex exponentials, trigonometry, Fourier analysis, and signal processing.",
    practicePrompt: "Prove Euler's formula using Taylor series expansions and evaluate e^(iπ) + 1 = 0.",
  },
  {
    id: "math-bayes",
    title: "Bayes' Theorem",
    category: "Mathematics",
    expression: "P(A|B) = [P(B|A) · P(A)] / P(B)",
    units: "Probability [0, 1]",
    variables: "P(A|B): posterior, P(B|A): likelihood, P(A): prior, P(B): marginal evidence",
    summary: "Updates hypothesis probabilities rigorously when new empirical evidence is observed.",
    practicePrompt: "Solve a medical diagnostic false-positive problem step-by-step using Bayes' Theorem.",
  },
  {
    id: "math-quadratic",
    title: "Quadratic Formula & Discriminant",
    category: "Mathematics",
    expression: "x = [-b ± √(b² - 4ac)] / (2a)",
    units: "Scalar roots",
    variables: "a, b, c: coefficients of ax² + bx + c = 0 (a ≠ 0)",
    summary: "Closed-form roots of any degree-2 polynomial; Δ = b² - 4ac determines real vs. complex conjugate roots.",
    practicePrompt: "Solve 3x² - 7x + 4 = 0 using both completing the square and the quadratic formula.",
  },
  {
    id: "math-ibp",
    title: "Integration by Parts",
    category: "Mathematics",
    expression: "∫ u dv = uv - ∫ v du",
    units: "Integral units",
    variables: "u(x), v(x): differentiable functions chosen via LIATE rule",
    summary: "Transforms products of functions into simpler integrals using the product rule inverse.",
    practicePrompt: "Evaluate ∫ x² · e^(3x) dx step-by-step using repeated integration by parts.",
  },
  {
    id: "chem-gibbs",
    title: "Gibbs Free Energy",
    category: "Chemistry",
    expression: "ΔG = ΔH - T·ΔS",
    units: "kJ/mol",
    variables: "ΔG: free energy change, ΔH: enthalpy change, T: temperature (K), ΔS: entropy change",
    summary: "Determines thermodynamic spontaneity at constant pressure and temperature (ΔG < 0 is spontaneous).",
    practicePrompt: "Given ΔH = -92.4 kJ/mol and ΔS = -198.3 J/(mol·K), find the temperature at which Haber ammonia synthesis flips spontaneity.",
  },
  {
    id: "chem-nernst",
    title: "Nernst Equation",
    category: "Chemistry",
    expression: "E_cell = E°_cell - (RT / nF) · ln(Q)",
    units: "Volts (V)",
    variables: "R: 8.314 J/(mol·K), T: Kelvin, n: moles of e⁻, F: 96485 C/mol, Q: reaction quotient",
    summary: "Computes non-standard electrochemical cell reduction potential as ion concentrations vary.",
    practicePrompt: "Compute E_cell at 298 K for a Zn/Cu Daniell cell with [Zn²⁺] = 0.01 M and [Cu²⁺] = 1.5 M given E° = 1.10 V.",
  },
  {
    id: "chem-ideal-gas",
    title: "Ideal Gas Law & Van der Waals Correction",
    category: "Chemistry",
    expression: "PV = nRT",
    units: "atm·L or Pa·m³",
    variables: "P: pressure, V: volume, n: moles, R: 0.08206 L·atm/(mol·K), T: temperature (K)",
    summary: "State equation modeling low-pressure ideal gas thermodynamics.",
    practicePrompt: "Calculate the volume of 2.5 moles of CO₂ at 310 K and 1.2 atm using PV = nRT, then compare with Van der Waals constants.",
  },
  {
    id: "chem-henderson",
    title: "Henderson-Hasselbalch Buffer Equation",
    category: "Chemistry",
    expression: "pH = pK_a + log₁₀([A⁻] / [HA])",
    units: "pH scale",
    variables: "pK_a: -log₁₀(K_a), [A⁻]: conjugate base molarity, [HA]: weak acid molarity",
    summary: "Predicts buffer solution pH and capacity near the weak acid's pK_a.",
    practicePrompt: "Compute the pH of an acetate buffer with 0.20 M acetic acid (pKa = 4.76) and 0.35 M sodium acetate.",
  },
  {
    id: "cs-attention",
    title: "Scaled Dot-Product Self-Attention",
    category: "Computer Science",
    expression: "Attention(Q, K, V) = softmax((Q · Kᵀ) / √d_k) · V",
    units: "Tensor output",
    variables: "Q: queries, K: keys, V: values, d_k: key dimension",
    summary: "Core Transformer weighting operator preventing dot-product softmax saturation at large d_k.",
    practicePrompt: "Walk through a concrete 2×2 matrix example of Scaled Dot-Product Attention and explain why dividing by √d_k stabilizes gradients.",
  },
  {
    id: "cs-bayes-entropy",
    title: "Shannon Information Entropy",
    category: "Computer Science",
    expression: "H(X) = -Σ p(x_i) · log₂(p(x_i))",
    units: "Bits per symbol",
    variables: "p(x_i): probability of symbol x_i",
    summary: "Measures average minimum bits required to encode an information source without loss.",
    practicePrompt: "Compute Shannon entropy for a biased coin (p=0.8, 0.2) and a fair 4-sided die.",
  },
  {
    id: "cs-master-theorem",
    title: "Divide-and-Conquer Master Theorem",
    category: "Computer Science",
    expression: "T(n) = a·T(n/b) + f(n),  c_crit = log_b(a)",
    units: "Asymptotic complexity Θ(·)",
    variables: "a ≥ 1 subproblems, b > 1 shrink factor, f(n): combine cost",
    summary: "Classifies asymptotic runtime of recursive algorithms such as Merge Sort, Binary Search, and Strassen.",
    practicePrompt: "Analyze T(n) = 2T(n/2) + n log n and T(n) = 4T(n/2) + n using the Master Theorem.",
  },
  {
    id: "cs-amdahl",
    title: "Amdahl's Law (Parallel Speedup Ceiling)",
    category: "Computer Science",
    expression: "S(N) = 1 / [(1 - p) + (p / N)]",
    units: "Speedup factor (×)",
    variables: "p: parallelizable fraction [0, 1], N: number of parallel processors",
    summary: "Quantifies the theoretical maximum speedup limited by the sequential portion (1 - p) of a workload.",
    practicePrompt: "If 85% of a training pipeline can run in parallel across 16 GPUs, compute the maximum theoretical speedup using Amdahl's Law.",
  },
];

export const DEFAULT_FLASHCARDS: FlashcardItem[] = [
  {
    id: "fc-bio-1",
    deck: "Cell Biology",
    front: "What drives ATP synthesis across the inner mitochondrial membrane?",
    back: "The proton-motive force (electrochemical H⁺ gradient) built by Complexes I, III, and IV powers the FoF1 ATP Synthase rotor to phosphorylate ADP + Pi into ATP.",
    hint: "Chemiosmotic coupling",
  },
  {
    id: "fc-bio-2",
    deck: "Cell Biology",
    front: "How does CRISPR-Cas9 recognize its DNA cleavage target?",
    back: "A guide RNA (sgRNA) base-pairs with a 20-nt target sequence immediately upstream of a Protospacer Adjacent Motif (PAM, e.g., 5'-NGG-3' for SpCas9).",
    hint: "Requires both sgRNA complementarity and PAM",
  },
  {
    id: "fc-bio-3",
    deck: "Cell Biology",
    front: "Why does TP53 act as the 'guardian of the genome'?",
    back: "p53 is a transcription factor activated by DNA damage that halts the cell cycle via p21, triggers DNA repair, or initiates apoptosis if repair fails.",
    hint: "Tumor suppressor checkpoint",
  },
  {
    id: "fc-bio-4",
    deck: "Cell Biology",
    front: "Distinguish competitive vs. allosteric enzyme inhibition.",
    back: "Competitive inhibitors bind the active site (raising apparent Km without changing Vmax); allosteric inhibitors bind elsewhere to alter conformation and Vmax.",
    hint: "Active site vs. regulatory site",
  },
  {
    id: "fc-la-1",
    deck: "Linear Algebra",
    front: "What does the Singular Value Decomposition (SVD) of any m×n matrix A guarantee?",
    back: "A = UΣVᵀ always exists, where U and V are orthogonal matrices and Σ holds non-negative singular values ordered descending along the diagonal.",
    hint: "Works even for non-square matrices",
  },
  {
    id: "fc-la-2",
    deck: "Linear Algebra",
    front: "When is a square matrix A invertible (non-singular)?",
    back: "Equivalently: det(A) ≠ 0, rank(A) = n, zero is not an eigenvalue of A, and the null space contains only the zero vector.",
    hint: "Check determinant, rank, and eigenvalues",
  },
  {
    id: "fc-la-3",
    deck: "Linear Algebra",
    front: "What is the geometric meaning of the determinant of a 2×2 or 3×3 matrix?",
    back: "The signed scaling factor of area (2D) or volume (3D) under the linear transformation; negative values flip orientation.",
    hint: "Volume scaling + orientation",
  },
  {
    id: "fc-la-4",
    deck: "Linear Algebra",
    front: "Why are eigenvalues of a real symmetric matrix always real?",
    back: "By the Spectral Theorem, real symmetric matrices (A = Aᵀ) have orthogonal eigenvectors and strictly real eigenvalues, making PCA covariance diagonalization exact.",
    hint: "Spectral Theorem",
  },
  {
    id: "fc-cs-1",
    deck: "Python & Algorithms",
    front: "Compare average vs. worst-case time complexity of Python dict lookup and Quicksort.",
    back: "dict lookup is O(1) average / O(n) pathological hash collision; Quicksort is O(n log n) average / O(n²) with bad pivot choices.",
    hint: "Hash table vs. partition tree",
  },
  {
    id: "fc-cs-2",
    deck: "Python & Algorithms",
    front: "When should you use Dijkstra's algorithm vs. Bellman-Ford?",
    back: "Dijkstra runs faster O((V+E) log V) for non-negative edge weights; Bellman-Ford O(VE) supports negative edge weights and detects negative cycles.",
    hint: "Negative weight constraint",
  },
  {
    id: "fc-cs-3",
    deck: "Python & Algorithms",
    front: "How does a Python generator save memory compared to a list comprehension?",
    back: "A generator (`yield`) evaluates lazily one element at a time in O(1) auxiliary memory, whereas a list materializes all elements in RAM upfront.",
    hint: "Lazy evaluation vs. eager allocation",
  },
  {
    id: "fc-cs-4",
    deck: "Python & Algorithms",
    front: "What does KV caching optimize during Transformer LLM decoding?",
    back: "It caches previous tokens' Key and Value projection tensors so each autoregressive decode step computes attention in O(n) instead of recomputing O(n²) over past tokens.",
    hint: "Autoregressive decode reuse",
  },
];

export function filterFormulas(
  formulas: FormulaEntry[],
  query: string,
  category: StemCategory
): FormulaEntry[] {
  const cleanQuery = query.trim().toLowerCase();
  return formulas.filter((item) => {
    const matchesCategory = category === "All" || item.category === category;
    if (!matchesCategory) return false;
    if (!cleanQuery) return true;
    return (
      item.title.toLowerCase().includes(cleanQuery) ||
      item.expression.toLowerCase().includes(cleanQuery) ||
      item.summary.toLowerCase().includes(cleanQuery) ||
      item.variables.toLowerCase().includes(cleanQuery) ||
      item.category.toLowerCase().includes(cleanQuery)
    );
  });
}

export function updateCardMastery(
  current: Record<string, FlashcardMasteryStatus>,
  cardId: string,
  status: FlashcardMasteryStatus
): Record<string, FlashcardMasteryStatus> {
  return {
    ...current,
    [cardId]: status,
  };
}

export function computeMasterySummary(
  cards: FlashcardItem[],
  masteryMap: Record<string, FlashcardMasteryStatus>
): { total: number; known: number; review: number; masteredPercent: number } {
  const total = cards.length;
  let known = 0;
  let review = 0;
  for (const card of cards) {
    const status = masteryMap[card.id];
    if (status === "known") known++;
    else if (status === "review") review++;
  }
  const masteredPercent = total > 0 ? Math.round((known / total) * 100) : 0;
  return { total, known, review, masteredPercent };
}
