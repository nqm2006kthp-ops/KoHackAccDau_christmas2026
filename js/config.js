// ─────────────────────────────────────────────────────────────
//  Christmas Night Journey — easy-to-edit settings
// ─────────────────────────────────────────────────────────────

// Logical picture size. Every logical pixel becomes one round dot of CELL screen pixels.
export const W = 270;
export const H = 300;
export const CELL = 4;

export const SETTINGS = {
  FPS: 30,                         // 30 is the sweet spot; raise to 60 on fast machines
  MASTER_VOLUME: 1.0,
  START_MUTED: false,
  TOOLTIP_GLOBE: 'Click the snow globe\n(Lần đầu bấm bị lag)',
  TOOLTIP_ENVELOPE: 'Open the letter\n(Bấm vào thư nhá)',
  ZOOM_MS: 2400,                   // zoom into the dome
  SWIRL_MS: 1800,                  // soft warm glow that dissolves into the room
};

// ─────────────────────────────────────────────────────────────
//  THE LETTER — change the words here
//  (body is a list of paragraphs; empty strings are skipped)
// ─────────────────────────────────────────────────────────────
export const LETTER_CONTENT = {
  title: 'A Christmas Letter',
  greeting: 'Gửi người đọc thư này,',
  body: [
    // 'If you are reading this, then the little train has brought you home once more, past the snowy fields and the sleepy villages with their lit windows.',
    // 'I wanted to tell you that this year I am grateful for the quiet moments: a warm cup of cocoa, the crackle of the fire, and the thought of you somewhere out there under the same falling snow.',
    // 'May your night be soft and golden, your heart light, and your new year full of small, bright wonders. Wherever the road takes you, there will always be a seat by the window and a light left on.',
    'Chúc người đọc thư này 🫵 không chỉ một Giáng Sinh mà những ngày khác đều gặp được chuyện vui, nếu gặp chuyện buồn thì cũng nhanh chóng giải quyết được. Chúc ví lúc nào cũng dày, công việc thuận lợi, gặp áp lực cũng đủ bình tĩnh để xử lý. Chúc tay to đến mức deadline gặp cũng phải né. Chúc khỏe như vâm để cái gì cũng chan được.',
    'Chúc năm nay và cả những năm sau nữa, vẫn luôn rạng rỡ như thế. Merry Chít Mớt 🎄'
  ],
  closing: 'Người gửi,',
  signature: 'Thằng Code Web 🙂‍↕️',
};
