import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { api, errorMessage } from "../../client";
import { Icon } from "../../icons";
import "./assistant.css";

interface Message {
  role: "user" | "assistant";
  content: string;
}
interface Reply {
  reply: string;
  model: string;
  seconds: number;
}

const suggestions = [
  "Hôm nay mình có lịch học gì?",
  "Tuần này có deadline nào?",
  "Mình nên làm bài nào trước?",
  "Có bài nào đang quá hạn không?",
];

// Render **bold**, bullet lines and paragraphs without injecting HTML.
const inline = (line: string) =>
  line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={j}>{part.slice(2, -2)}</strong> : part,
  );
const rich = (text: string): ReactNode =>
  text
    .split("\n")
    .filter((line) => line.trim())
    .map((line, i) => {
      const bullet = /^(\s*)[*-]\s+(.*)$/.exec(line);
      return bullet ? (
        <p key={i} className={bullet[1].length >= 2 ? "bullet nested" : "bullet"}>
          {inline(bullet[2])}
        </p>
      ) : (
        <p key={i}>{inline(line)}</p>
      );
    });

export function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState("");
  const log = useRef<HTMLDivElement>(null);

  // Let the local model read this account's data while the user is still typing.
  useEffect(() => {
    if (open && messages.length === 0) api("/assistant/warm", { method: "POST" }).catch(() => undefined);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const next: Message[] = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const result = await api<Reply>("/assistant/chat", {
        method: "POST",
        data: { messages: next.slice(-12) },
      });
      setMessages([...next, { role: "assistant", content: result.reply }]);
      setMeta(`${result.model} · ${result.seconds}s · chạy trên máy`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  return (
    <div className="assistant-root">
      {open && (
        <section className="assistant-panel" aria-label="Trợ lý UniPlan">
          <header>
            <span>
              <Icon name="spark" size={18} /> Trợ lý UniPlan
            </span>
            <button type="button" aria-label="Đóng trợ lý" onClick={() => setOpen(false)}>
              <Icon name="x" size={18} />
            </button>
          </header>
          <div className="assistant-log" ref={log}>
            {messages.length === 0 && (
              <div className="assistant-empty">
                <p>Hỏi về lịch học, sự kiện và deadline của bạn. Mô hình chạy cục bộ, chỉ đọc dữ liệu của tài khoản này.</p>
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => void send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`assistant-msg from-${m.role}`}>
                {m.role === "assistant" ? rich(m.content) : m.content}
              </div>
            ))}
            {busy && <div className="assistant-msg from-assistant typing">Đang suy nghĩ…</div>}
            {error && <div className="assistant-error">{error}</div>}
          </div>
          {meta && <small className="assistant-meta">{meta}</small>}
          <form onSubmit={submit}>
            <input
              value={draft}
              maxLength={2000}
              placeholder="Ví dụ: thứ 5 này mình học gì?"
              onChange={(e) => setDraft(e.target.value)}
              disabled={busy}
              autoFocus
            />
            <button type="submit" disabled={busy || !draft.trim()} aria-label="Gửi">
              <Icon name="arrow" size={18} />
            </button>
          </form>
        </section>
      )}
      <button
        type="button"
        className="assistant-toggle"
        aria-expanded={open}
        aria-label={open ? "Đóng trợ lý" : "Mở trợ lý UniPlan"}
        onClick={() => setOpen(!open)}
      >
        <Icon name={open ? "x" : "spark"} size={22} />
      </button>
    </div>
  );
}
