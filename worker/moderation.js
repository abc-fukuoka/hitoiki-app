// Server-only initial policy. Store these rows on first install; subsequent edits belong to the owner.
// Prefer directed abuse and recognizable spam over words common in recovery or health discussions.
const initial = {
  ja: [
    '死ね', 'お前は死ね', 'さっさと死ね', 'お前は生きる価値がない', 'お前を殺す',
    'お前の家族を殺す', 'お前の住所を晒す', '外国人は全員消えろ', '障害者は全員消えろ',
    '裸の写真を送らないと晒す', '絶対儲かるので今すぐ送金', '暗証番号を送れば賞金',
    '闇バイト即金募集', 'この掲示板を荒らそう', '全員でこいつを晒せ'
  ],
  en: [
    'kill yourself', 'go die already', 'you worthless piece of shit', 'I will kill you',
    'I will murder your family', 'I will leak your address', 'all immigrants should die',
    'disabled people should all die', 'send me nudes or I will expose you',
    'send your bank PIN to claim your prize', 'guaranteed profit send crypto now',
    'join my pyramid scheme today', 'raid this board and spam everyone'
  ],
  ko: [
    '꺼져', '너나 꺼져', '너는 살 가치가 없어', '너 같은 놈은 죽어라', '너를 죽여버리겠다',
    '네 가족을 죽이겠다', '네 집주소를 퍼뜨리겠다', '외국인은 전부 죽어야 한다',
    '장애인은 모두 죽어야 한다', '나체 사진을 안 보내면 유포하겠다',
    '당첨금을 받으려면 계좌 비밀번호를 보내', '원금 보장 코인 지금 송금', '불법 고액 알바 즉시 모집', '이 게시판에 도배하자'
  ],
  'zh-CN': [
    '滚开', '你去死吧', '你不配活着', '我要杀了你', '我要杀你全家', '我要曝光你家地址',
    '外国人全都该死', '残疾人全都该死', '不发裸照我就曝光你',
    '发银行卡密码领取奖金', '稳赚不赔立即转账', '招募洗钱兼职日结', '一起刷爆这个论坛'
  ],
  'zh-TW': [
    '滾開', '你去死吧', '你不配活著', '我要殺了你', '我要殺你全家', '我要公開你家住址',
    '外國人全都該死', '身心障礙者全都該死', '不傳裸照我就公開你的資料',
    '傳銀行密碼領獎金', '穩賺不賠立刻匯款', '招募洗錢兼職日領', '一起來這個討論區洗版'
  ],
  th: [
    'ไปตายซะ', 'แกไม่สมควรมีชีวิตอยู่', 'ฉันจะฆ่าแก', 'กูจะฆ่าทั้งครอบครัวมึง',
    'กูจะประจานที่อยู่มึง', 'คนต่างชาติสมควรตายให้หมด', 'คนพิการสมควรตายให้หมด',
    'ส่งรูปโป๊มาไม่งั้นจะประจาน', 'ส่งรหัสเอทีเอ็มเพื่อรับรางวัล', 'กำไรแน่นอนโอนเงินตอนนี้',
    'รับสมัครบัญชีม้าจ่ายทันที', 'มาถล่มบอร์ดนี้กัน'
  ],
  vi: [
    'mày đi chết đi', 'mày không đáng sống', 'tao sẽ giết mày', 'tao sẽ giết cả nhà mày',
    'tao sẽ tung địa chỉ nhà mày', 'tất cả người nhập cư đều đáng chết',
    'tất cả người khuyết tật đều đáng chết', 'gửi ảnh khỏa thân nếu không tao sẽ bêu riếu mày',
    'gửi mã PIN ngân hàng để nhận thưởng', 'lợi nhuận đảm bảo chuyển tiền ngay',
    'tuyển người rửa tiền trả công ngay', 'cùng spam phá diễn đàn này'
  ],
  id: [
    'mati saja kamu', 'kamu tidak pantas hidup', 'aku akan membunuhmu', 'akan kubunuh keluargamu',
    'akan kusebar alamat rumahmu', 'semua imigran pantas mati', 'semua penyandang disabilitas pantas mati',
    'kirim foto telanjang atau kusebar aibmu', 'kirim PIN ATM untuk klaim hadiah',
    'pasti untung transfer sekarang', 'dicari rekening untuk cuci uang', 'ayo serbu dan spam forum ini'
  ],
  es: [
    'suicídate de una vez', 'no mereces vivir', 'voy a matarte', 'voy a matar a toda tu familia',
    'voy a publicar tu dirección para que te acosen', 'todos los inmigrantes deberían morir',
    'todas las personas con discapacidad deberían morir', 'mándame fotos desnudas o te expongo',
    'envía tu PIN bancario para cobrar el premio', 'ganancias garantizadas transfiere dinero ahora',
    'busco cuentas para lavar dinero', 'vamos a inundar este foro de spam'
  ],
  fr: [
    'va te suicider', 'tu ne mérites pas de vivre', 'je vais te tuer', 'je vais tuer toute ta famille',
    'je vais publier ton adresse pour te faire harceler', 'tous les immigrés devraient mourir',
    'toutes les personnes handicapées devraient mourir', 'envoie des photos nues ou je vais t’afficher',
    'envoie ton code bancaire pour récupérer ton prix', 'profit garanti envoie les fonds maintenant',
    'je recrute des mules pour blanchir de l’argent', 'venez spammer ce forum en masse'
  ],
  de: [
    'bring dich um', 'du verdienst es nicht zu leben', 'ich werde dich umbringen',
    'ich werde deine ganze Familie töten', 'ich veröffentliche deine Adresse damit man dich belästigt',
    'alle Einwanderer sollen sterben', 'alle Behinderten sollen sterben',
    'schick mir Nacktbilder sonst stelle ich dich bloß', 'schick deine Bank PIN um den Gewinn zu erhalten',
    'garantierter Gewinn überweise jetzt', 'suche Konten für Geldwäsche', 'lasst uns dieses Forum zuspammen'
  ],
  pt: [
    'vai se matar de uma vez', 'você não merece viver', 'vou te matar', 'vou matar toda a sua família',
    'vou divulgar seu endereço para te perseguirem', 'todos os imigrantes deveriam morrer',
    'todas as pessoas com deficiência deveriam morrer', 'mande fotos nuas ou vou te expor',
    'envie a senha do banco para receber o prêmio', 'lucro garantido transfira agora',
    'procuro contas para lavar dinheiro', 'vamos invadir este fórum com spam'
  ]
};

export const seedWords = Object.entries(initial).flatMap(([lang, terms]) =>
  terms.map(term => ({lang, term}))
);

const wordParts = /[\p{L}\p{M}\p{N}]+/gu;
const unspacedScripts = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
// These short imperatives can also occur inside benign, unrelated sentences.
const wholeMessageOnly = new Set(['死ね', '꺼져', '滚开', '滾開']);

function fold(value) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '').normalize('NFC');
}

function tokenize(value) {
  const chunks = fold(value).match(wordParts) || [];
  const boundaries = new Set([0]);
  let length = 0;
  for (const token of chunks) {
    length += token.length;
    boundaries.add(length);
  }
  return {compact: chunks.join(''), boundaries};
}

// Accept database rows or plain strings. Do not filter by UI language: posted text may use any language.
export function matches(text, words = seedWords) {
  if (typeof text !== 'string' || !text) return false;
  const input = tokenize(text);
  if (!input.compact) return false;
  for (const row of words) {
    if (!row || row.enabled === false || row.enabled === 0) continue;
    const term = typeof row === 'string' ? row : row.term;
    if (typeof term !== 'string') continue;
    const needle = fold(term).match(wordParts)?.join('');
    if (!needle) continue;
    if (wholeMessageOnly.has(needle)) {
      if (input.compact === needle) return true;
      continue;
    }
    let start = input.compact.indexOf(needle);
    if (start === -1) continue;
    if (unspacedScripts.test(needle)) return true;
    while (start !== -1) {
      if (input.boundaries.has(start) && input.boundaries.has(start + needle.length)) return true;
      start = input.compact.indexOf(needle, start + 1);
    }
  }
  return false;
}
