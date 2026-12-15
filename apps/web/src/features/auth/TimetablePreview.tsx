// Decorative sample week shown beside the sign-in form. Purely visual: hidden from assistive tech.
type Tone = "blue" | "orange" | "teal" | "purple" | "due";
type Block = { day: number; row: number; span: number; title: string; note: string; tone: Tone };

const days = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const today = 2;
const hours = ["7:00", "9:00", "11:00", "13:00", "15:00", "17:00"];
const blocks: Block[] = [
  { day: 0, row: 1, span: 3, title: "Chương trình dịch", note: "D9-401", tone: "blue" },
  { day: 0, row: 9, span: 3, title: "Lập trình mạng", note: "Thực hành, D6-302", tone: "purple" },
  { day: 1, row: 7, span: 3, title: "Lập trình web", note: "TC-205", tone: "orange" },
  { day: 2, row: 2, span: 2, title: "An toàn thông tin", note: "D3-101", tone: "teal" },
  { day: 2, row: 7, span: 2, title: "Hạn nộp 17:00", note: "Bài tập Parser", tone: "due" },
  { day: 3, row: 4, span: 3, title: "Lập trình mạng", note: "D6-302", tone: "purple" },
  { day: 3, row: 10, span: 2, title: "An toàn thông tin", note: "Lab, D3-101", tone: "teal" },
  { day: 4, row: 1, span: 3, title: "Chương trình dịch", note: "Thực hành", tone: "blue" },
  { day: 5, row: 3, span: 2, title: "Lập trình web", note: "Học bù", tone: "orange" },
];

export function TimetablePreview() {
  return (
    <div className="tkb-preview" aria-hidden="true">
      <StudyDoodles />
      <div className="tkb-head">
        <span />
        {days.map((day, index) => (
          <span key={day} className={index === today ? "is-today" : undefined}>
            {day}
            {index === today && <em>hôm nay</em>}
          </span>
        ))}
      </div>
      <div className="tkb-grid">
        {hours.map((hour, index) => (
          <span key={hour} className="tkb-hour" style={{ gridRow: index * 2 + 1 }}>
            {hour}
          </span>
        ))}
        {blocks.map((block) => (
          <div
            key={`${block.day}-${block.row}`}
            className={`tkb-block tone-${block.tone}`}
            style={{ gridColumn: block.day + 2, gridRow: `${block.row} / span ${block.span}` }}
          >
            <b>{block.title}</b>
            <span>{block.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StudyDoodles() {
  return (
    <div className="tkb-doodles">
      <svg style={{ left: "22%", top: "7%", rotate: "-12deg" }} width="96" height="74" viewBox="0 0 96 74" fill="none" stroke="#8fa2d6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M48 14C38 6 20 5 6 9v56c14-4 32-3 42 5 10-8 28-9 42-5V9C76 5 58 6 48 14z" fill="#e6ecfb" />
        <path d="M48 14v56M14 22c9-2 19-1 26 3M14 33c9-2 19-1 26 3M56 25c7-4 17-5 26-3M56 36c7-4 17-5 26-3" />
      </svg>
      <svg style={{ left: "9%", top: "36%", rotate: "8deg" }} width="70" height="96" viewBox="0 0 70 96" fill="none" stroke="#a48bd8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="35" cy="12" r="6" fill="#efe9fa" />
        <path d="M31 17L12 88M39 17l19 71M12 88l-2 6M58 88l2 6M19 60c10 6 22 6 32 0" />
      </svg>
      <svg style={{ left: "73%", top: "30%", rotate: "14deg" }} width="40" height="230" viewBox="0 0 40 230" fill="none" stroke="#e3a35f" strokeWidth="2">
        <rect x="4" y="4" width="32" height="222" rx="5" fill="#fdf1e3" />
        <path d="M4 20h12M4 36h8M4 52h12M4 68h8M4 84h12M4 100h8M4 116h12M4 132h8M4 148h12M4 164h8M4 180h12M4 196h8M4 212h12" />
      </svg>
      <svg style={{ left: "88%", top: "42%", rotate: "-28deg" }} width="34" height="190" viewBox="0 0 34 190" fill="none" stroke="#5f84e0" strokeWidth="2" strokeLinejoin="round">
        <path d="M5 30h24v128L17 186 5 158z" fill="#e3eafc" />
        <path d="M5 30V12a12 12 0 0 1 24 0v18" fill="#f6c8cf" />
        <path d="M5 158h24M11 168l6 18 6-18M5 40h24" />
      </svg>
      <svg style={{ left: "84%", top: "82%", rotate: "6deg" }} width="74" height="96" viewBox="0 0 74 96" fill="none" stroke="#4fae9f" strokeWidth="2" strokeLinejoin="round">
        <rect x="4" y="4" width="66" height="88" rx="9" fill="#e2f4f1" />
        <rect x="13" y="13" width="48" height="18" rx="3" />
        <circle cx="18" cy="46" r="3.5" /><circle cx="37" cy="46" r="3.5" /><circle cx="56" cy="46" r="3.5" />
        <circle cx="18" cy="62" r="3.5" /><circle cx="37" cy="62" r="3.5" /><circle cx="56" cy="62" r="3.5" />
        <circle cx="18" cy="78" r="3.5" /><circle cx="37" cy="78" r="3.5" />
        <rect x="51" y="72" width="10" height="12" rx="3" />
      </svg>
      <svg style={{ left: "24%", top: "84%", rotate: "-8deg" }} width="104" height="70" viewBox="0 0 104 70" fill="none" stroke="#8fa2d6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M52 6L4 26l48 20 48-20z" fill="#e6ecfb" />
        <path d="M24 34v18c8 8 48 8 56 0V34M96 28v22" />
        <circle cx="96" cy="54" r="3" fill="#8fa2d6" />
      </svg>
      <svg style={{ left: "50%", top: "82%", rotate: "18deg" }} width="78" height="40" viewBox="0 0 78 40" fill="none" stroke="#d97b92" strokeWidth="2" strokeLinejoin="round">
        <path d="M20 4h50a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H20z" fill="#fbe3e9" />
        <path d="M20 4H8a4 4 0 0 0-4 4v24a4 4 0 0 0 4 4h12z" fill="#dfe7fb" stroke="#8fa2d6" />
      </svg>
      <svg style={{ left: "60%", top: "4%", rotate: "-20deg" }} width="30" height="70" viewBox="0 0 30 70" fill="none" stroke="#a48bd8" strokeWidth="2.2" strokeLinecap="round">
        <path d="M10 20v34a6 6 0 0 0 12 0V14a9 9 0 0 0-18 0v40a12 12 0 0 0 24 0V22" />
      </svg>
    </div>
  );
}
