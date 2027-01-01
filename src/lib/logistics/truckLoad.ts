/**
 * Berapa yang muat di satu kendaraan, dan aturan apa yang lebih dulu membatasi.
 *
 * Tiga hal membatasi setiap muatan, dan hampir semua perdebatan di halaman muat
 * sebenarnya adalah ketidaksepakatan tentang yang mana di antara ketiganya yang
 * sedang mengikat. Petugas muat melihat masih ada celah dan yakin satu palet
 * lagi masuk. Sopir yang nanti berhadapan dengan jembatan timbang melihat
 * persoalan yang sama sekali berbeda. Dan keduanya bisa sama-sama benar tentang
 * ruang dan berat, lalu sama-sama keliru soal kelas jalan yang dilewati.
 *
 * Karena itu modul ini tidak pernah mengembalikan satu angka "muat sekian". Ia
 * mengembalikan ketiga batas dan menyebut mana yang mengikat, sebab justru itu
 * fakta yang menentukan tindakan berikutnya.
 *
 * Geometrinya sengaja yang paling sederhana: coba enam cara mendirikan kardus,
 * ambil `floor(P/p) x floor(L/l) x floor(T/t)` terbaik. Kru muat berpengalaman
 * mencampur arah dan mengalahkan angka ini. Itu disengaja -- menampilkan
 * susunan yang lebih pintar daripada yang sanggup dibangun halaman gudang akan
 * memasukkan angka yang tidak bisa ditepati ke dalam penawaran.
 */

import type { Dimensions } from "./volume";
import { cbmPerPiece, dimsInMetres } from "./volume";
import type { VehicleArchetype } from "../../content/reference/vehicles";
import { DIMENSION_LIMITS, ROAD_CLASSES, type RoadClass } from "../../content/reference/regulations";

export interface LoadPlanInput {
  carton: Dimensions;
  weightPerCarton: number;
  /** Ruang muat bagian dalam, dalam meter. */
  body: { length: number; width: number; height: number };
  /** Batas berat muatan yang dipakai, dalam kg. */
  payloadKg: number;
  /** Jumlah kardus yang benar-benar ingin dikirim. Opsional. */
  desiredQuantity?: number;
  /** Boleh direbahkan? Matikan untuk barang bertanda this way up. */
  allowRotation: boolean;
}

export interface LoadPlan {
  /** Jumlah terbaik dari geometri saja, mengabaikan berat. */
  fitByVolume: number;
  /** Jumlah terbaik dari batas berat saja, mengabaikan bentuk. `null` bila berat kardus belum diisi. */
  fitByWeight: number | null;
  /** Yang benar-benar bisa dimuat. */
  maxCartons: number;
  /** `none`: kardus tidak masuk bak. `too-heavy`: masuk, tetapi satu kardus saja sudah melewati batas berat. */
  limitedBy: "volume" | "weight" | "both" | "none" | "too-heavy";
  perLayer: number;
  layers: number;
  cartonCbm: number;
  usedCbm: number;
  bodyCbm: number;
  volumeUtilisation: number;
  loadedWeight: number;
  weightUtilisation: number;
  /** Unit yang dibutuhkan untuk mengangkut `desiredQuantity`. */
  trucksNeeded: number | null;
  /** Kardus yang naik ke unit terakhir. */
  remainderCartons: number | null;
}

/**
 * Berapa kali `part` masuk utuh ke dalam `whole`.
 *
 * Toleransinya wajib ada. 2,4 / 0,4 dalam floating point adalah
 * 5,999999999999999, sehingga `Math.floor` polos melaporkan lima baris kardus
 * 40 cm pada bak selebar 2,4 meter, padahal enam. Kesalahan itu berlipat di
 * lebar dan tinggi sekaligus, dan hasilnya tetap terlihat wajar.
 */
function wholeFits(whole: number, part: number): number {
  return Math.max(0, Math.floor(whole / part + 1e-6));
}

/** Enam cara sebuah kardus persegi bisa berdiri. */
function orientations(l: number, w: number, h: number): Array<[number, number, number]> {
  return [
    [l, w, h],
    [w, l, h],
    [l, h, w],
    [h, l, w],
    [w, h, l],
    [h, w, l],
  ];
}

export function planLoad(input: LoadPlanInput): LoadPlan {
  const cartonCbm = cbmPerPiece(input.carton);
  const bodyCbm = input.body.length * input.body.width * input.body.height;

  // Ruang muat selalu dinyatakan dalam meter, jadi kardus dikonversi lebih dulu
  // sebelum satu perbandingan pun dilakukan. Pengguna mengetik ukuran kardus
  // dalam sentimeter dan ruang muat dalam meter tanpa sadar berpindah satuan,
  // dan ketidakcocokan itu tidak memunculkan error -- ia diam-diam melaporkan
  // bahwa seratus palet muat.
  const { length: cl, width: cw, height: ch } = dimsInMetres(input.carton);

  const candidates = input.allowRotation ? orientations(cl, cw, ch) : [[cl, cw, ch] as [number, number, number]];

  let best = { perLayer: 0, layers: 0, total: 0 };
  for (const [a, b, c] of candidates) {
    if (a <= 0 || b <= 0 || c <= 0) continue;
    const alongLength = wholeFits(input.body.length, a);
    const alongWidth = wholeFits(input.body.width, b);
    const stacked = wholeFits(input.body.height, c);
    const perLayer = alongLength * alongWidth;
    const total = perLayer * stacked;
    if (total > best.total) best = { perLayer, layers: stacked, total };
  }

  const fitByVolume = best.total;
  const fitByWeight =
    input.weightPerCarton > 0 ? wholeFits(input.payloadKg, input.weightPerCarton) : Number.POSITIVE_INFINITY;

  const maxCartons = Math.max(0, Math.min(fitByVolume, fitByWeight));

  let limitedBy: LoadPlan["limitedBy"] = "none";
  if (fitByVolume === 0) limitedBy = "none";
  else if (fitByWeight === 0) limitedBy = "too-heavy";
  else if (fitByVolume === fitByWeight) limitedBy = "both";
  else if (fitByVolume < fitByWeight) limitedBy = "volume";
  else limitedBy = "weight";

  const usedCbm = maxCartons * cartonCbm;
  const loadedWeight = maxCartons * input.weightPerCarton;

  let trucksNeeded: number | null = null;
  let remainderCartons: number | null = null;
  if (input.desiredQuantity && input.desiredQuantity > 0 && maxCartons > 0) {
    trucksNeeded = Math.ceil(input.desiredQuantity / maxCartons);
    const onLast = input.desiredQuantity % maxCartons;
    remainderCartons = onLast === 0 ? maxCartons : onLast;
  }

  return {
    fitByVolume,
    fitByWeight: Number.isFinite(fitByWeight) ? fitByWeight : null,
    maxCartons,
    limitedBy,
    perLayer: best.perLayer,
    layers: best.layers,
    cartonCbm,
    usedCbm,
    bodyCbm,
    volumeUtilisation: bodyCbm > 0 ? usedCbm / bodyCbm : 0,
    loadedWeight,
    weightUtilisation: input.payloadKg > 0 ? loadedWeight / input.payloadKg : 0,
    trucksNeeded,
    remainderCartons,
  };
}

/**
 * Perkiraan berat kosong kelas armada dalam kg: rating GVW/GCW dikurangi
 * payload perencanaan. `null` bila rating sumbernya bukan angka kendaraan
 * ("GCW/JBKI dependent", berat kotor kontainer, dan sejenisnya).
 */
export function estimatedTareKg(vehicle: VehicleArchetype): number | null {
  const match = /^(?:GCW )?(?:[\d.]+ sampai )?([\d.]+)$/.exec(vehicle.rating.replace("≤", ""));
  if (!match) return null;
  const tare = (Number(match[1]) - vehicle.planningPayload.max) * 1000;
  return tare > 0 ? Math.round(tare) : null;
}

export type ComplianceLevel = "ok" | "periksa" | "langgar";

export interface ComplianceCheck {
  level: ComplianceLevel;
  title: string;
  detail: string;
}

export interface ComplianceInput {
  vehicle: VehicleArchetype;
  /** Kelas jalan pada rute yang dilalui. */
  roadClass: RoadClass;
  /** Berat muatan yang direncanakan, kg. */
  loadedWeightKg: number;
  /** Batas berat muatan yang dipakai pengguna, kg. */
  payloadLimitKg: number;
  bodyWidthM: number;
}

/**
 * Pemeriksaan terhadap batas yang berlaku di jalan, bukan di halaman gudang.
 *
 * Ini bagian yang membuat kalkulator berhenti menjadi kalkulator ruang belaka.
 * Menghitung berapa kardus yang muat itu aritmetika; menjawab apakah muatan itu
 * boleh berjalan di rute tersebut adalah pertanyaan yang sebenarnya.
 *
 * Nadanya sengaja tidak menghakimi. Alat ini tidak tahu STNK unit yang dipakai,
 * tidak tahu berat kosongnya setelah karoseri, dan tidak tahu izin rutenya --
 * jadi ia menyebut apa yang perlu diperiksa dan ke mana angka pastinya harus
 * dicari, alih-alih menyatakan sesuatu sah atau tidak sah.
 */
export function checkCompliance(input: ComplianceInput, isEn = false): ComplianceCheck[] {
  const checks: ComplianceCheck[] = [];
  const { vehicle, roadClass } = input;
  const locale = isEn ? "en-US" : "id-ID";
  const roadCode = isEn ? roadClass.codeEn : roadClass.code;

  const payloadMaxKg = vehicle.planningPayload.max * 1000;
  if (input.loadedWeightKg > payloadMaxKg) {
    checks.push({
      level: "periksa",
      title: isEn ? "Load exceeds this class's estimated capacity" : "Muatan melampaui perkiraan kapasitas kelas ini",
      detail: isEn
        ? `The planned load of ${Math.round(input.loadedWeightKg).toLocaleString(locale)} kg is above this class's estimated upper limit, roughly ${payloadMaxKg.toLocaleString(locale)} kg. That estimate is not a legal figure -- the binding one is the JBI on the vehicle's documents minus its tare weight after the body is fitted. Confirm against the STNK and the periodic inspection result for the unit used.`
        : `Rencana muat ${Math.round(input.loadedWeightKg).toLocaleString(locale)} kg berada di atas perkiraan batas atas kelas ini, sekitar ${payloadMaxKg.toLocaleString(locale)} kg. Perkiraan ini bukan angka legal, yang mengikat adalah JBI pada dokumen kendaraan dikurangi berat kosongnya setelah karoseri. Pastikan ke STNK dan hasil uji berkala unit yang dipakai.`,
    });
  }

  const { maxWidthM, maxLengthM, mstTon } = roadClass;

  if (input.bodyWidthM > DIMENSION_LIMITS.widthM) {
    checks.push({
      level: "langgar",
      title: isEn ? "Body width exceeds the vehicle limit" : "Lebar ruang muat melebihi batas kendaraan",
      detail: isEn
        ? `The maximum width for a motor vehicle is ${DIMENSION_LIMITS.widthM} meters. The interior load space cannot be wider than the vehicle itself, so ${input.bodyWidthM} meters is most likely a typo or a unit mix-up.`
        : `Lebar maksimum kendaraan bermotor adalah ${DIMENSION_LIMITS.widthM} meter. Ruang muat bagian dalam tidak mungkin lebih lebar daripada kendaraannya sendiri, jadi angka ${input.bodyWidthM} meter kemungkinan besar salah ketik atau salah satuan.`,
    });
  } else if (maxWidthM !== null && input.bodyWidthM >= maxWidthM) {
    // `>=`, karena yang diukur adalah ruang dalam: bodi yang bagian dalamnya
    // persis selebar batas jalan pasti lebih lebar dari batas itu di luarnya.
    const rulesOutStandardBody = maxWidthM < 2.4;
    checks.push({
      level: "langgar",
      title: isEn ? `Too wide for ${roadCode} roads` : `Terlalu lebar untuk jalan ${roadClass.code}`,
      detail: isEn
        ? `${roadCode} caps vehicle width at ${maxWidthM} meters, while the selected body is already ${input.bodyWidthM} meters before accounting for wall thickness.${rulesOutStandardBody ? " A standard 2.4-2.5 meter body cannot travel on this road class." : ""}`
        : `${roadClass.code} membatasi lebar kendaraan sampai ${maxWidthM} meter, sedangkan ruang muat yang dipilih sudah ${input.bodyWidthM} meter sebelum menghitung tebal dinding bodi.${rulesOutStandardBody ? " Bodi standar 2,4 sampai 2,5 meter tidak bisa melewati ruas jalan kelas ini." : ""}`,
    });
  }

  if (vehicle.overallLengthM && maxLengthM !== null && vehicle.overallLengthM > maxLengthM) {
    checks.push({
      level: "langgar",
      title: isEn ? `Too long for ${roadCode} roads` : `Terlalu panjang untuk jalan ${roadClass.code}`,
      detail: isEn
        ? `This vehicle class's overall length is roughly ${vehicle.overallLengthM} meters, while ${roadCode} caps it at ${maxLengthM} meters. Pick a different vehicle, or confirm the route runs on a higher road class.`
        : `Panjang keseluruhan kelas armada ini sekitar ${vehicle.overallLengthM} meter, sementara ${roadClass.code} membatasi sampai ${maxLengthM} meter. Pilih armada lain, atau pastikan rutenya melewati kelas jalan yang lebih tinggi.`,
    });
  }

  // MST membatasi berat per sumbu, bukan berat total, jadi yang bisa dilakukan
  // di sini hanyalah menunjukkan batas kasar dan menyebut apa yang menentukan
  // sesungguhnya. Menampilkan angka lolos/tidak lolos yang seolah pasti akan
  // lebih berbahaya daripada tidak memeriksa sama sekali.
  //
  // Batas kasar itu menyangkut berat TOTAL, jadi berat kosong truk harus ikut.
  // Membandingkannya dengan berat muatan saja akan meloloskan hampir semua
  // rencana, termasuk yang jelas kelebihan begitu truknya sendiri ditimbang.
  const axles = Number(vehicle.totalAxles);
  if (mstTon === null) {
    checks.push({
      level: "periksa",
      title: isEn ? "Limits on this road class are set per permit" : "Batas di kelas jalan ini ditetapkan per izin",
      detail: isEn
        ? "Special class roads have no general width, length, or axle-load figure. Check the numbers on the permit for the section you will use."
        : "Jalan kelas khusus tidak punya angka umum untuk lebar, panjang, maupun muatan sumbu. Cocokkan rencana ini dengan angka pada izin ruas yang akan dilewati.",
    });
  } else if (Number.isFinite(axles) && axles > 0) {
    const roughLimitKg = axles * mstTon * 1000;
    const loadKg = Math.round(input.loadedWeightKg);
    const tareKg = estimatedTareKg(vehicle);
    const grossKg = loadKg + (tareKg ?? 0);
    const kg = (n: number) => n.toLocaleString(locale);
    const grossText = isEn
      ? tareKg === null
        ? `Your ${kg(loadKg)} kg load leaves at most ${kg(Math.max(0, roughLimitKg - loadKg))} kg for the empty vehicle.`
        : `Your ${kg(loadKg)} kg load plus an estimated ${kg(tareKg)} kg empty vehicle comes to ${kg(grossKg)} kg.`
      : tareKg === null
        ? `Muatan ${kg(loadKg)} kg menyisakan paling banyak ${kg(Math.max(0, roughLimitKg - loadKg))} kg untuk berat kosong kendaraannya.`
        : `Muatan ${kg(loadKg)} kg ditambah perkiraan berat kosong ${kg(tareKg)} kg menjadi ${kg(grossKg)} kg.`;
    checks.push({
      level: grossKg > roughLimitKg ? "periksa" : "ok",
      title: isEn ? `Maximum axle load on ${roadCode} roads` : `Muatan sumbu terberat di jalan ${roadClass.code}`,
      detail: isEn
        ? `${roadCode} caps the maximum single-axle load at ${mstTon} tonnes. With ${axles} axles, the rough limit for vehicle and cargo together is about ${kg(roughLimitKg)} kg. ${grossText} MST caps each axle, not the total, so a load stacked toward the rear can violate it even while the total is still within limits.`
        : `${roadClass.code} membatasi muatan sumbu terberat ${mstTon} ton. Dengan ${axles} sumbu, batas kasar berat kendaraan berikut muatannya sekitar ${kg(roughLimitKg)} kg. ${grossText} MST membatasi per sumbu, bukan total, jadi muatan yang menumpuk di belakang bisa melanggar meski berat totalnya masih aman.`,
    });
  }

  checks.push({
    level: "ok",
    title: isEn ? "Toll and ferry class" : "Golongan tol dan penyeberangan",
    detail: isEn
      ? `This vehicle class typically falls into toll class ${vehicle.tollClass} and ferry class ${vehicle.ferryClass}. Toll class follows axle count, ferry class follows overall length -- two different bases, and both need to feed into the route cost calculation.`
      : `Kelas armada ini umumnya masuk golongan tol ${vehicle.tollClass} dan golongan penyeberangan ${vehicle.ferryClass}. Golongan tol mengikuti jumlah gandar, golongan penyeberangan mengikuti panjang keseluruhan, dua logika yang berbeda, dan keduanya perlu masuk perhitungan biaya rute.`,
  });

  return checks;
}

export function defaultRoadClass(): RoadClass {
  return ROAD_CLASSES[0];
}
