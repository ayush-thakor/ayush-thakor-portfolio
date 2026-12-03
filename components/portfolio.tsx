"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { resume } from "@/data/resume";

const BinaryField = dynamic(() => import("./binary-field"), {
  ssr: false,
  loading: () => <div className="binary-field binary-field-loading" aria-hidden="true" />,
});

function SectionTitle({ n, children }: { n: string; children: string }) {
  const [decoded, setDecoded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setDecoded(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <div className="section-heading" ref={ref}>
      <span className="section-no">
        {n} {"//"}
      </span>
      <h2>
        {decoded
          ? children
          : children
              .split("")
              .map((c, i) => (c === " " ? " " : i % 2 ? "0" : "1"))
              .join("")}
      </h2>
    </div>
  );
}
function Byte() {
  return (
    <span className="bits" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} className={i < 6 ? "on" : ""}>
          {i < 6 ? "1" : "0"}
        </i>
      ))}
    </span>
  );
}

export default function Portfolio() {
  const [boot, setBoot] = useState(true),
    [bootPct, setBootPct] = useState(0),
    [theme, setTheme] = useState(false),
    [calm, setCalm] = useState(false),
    [recruiter, setRecruiter] = useState(false),
    [palette, setPalette] = useState(false),
    [toast, setToast] = useState(""),
    [flood, setFlood] = useState(0),
    [progress, setProgress] = useState(0),
    [decodedName, setDecodedName] = useState(false),
    [activeCmd, setActiveCmd] = useState(0),
    [portraitReady, setPortraitReady] = useState(false),
    [compileSignal, setCompileSignal] = useState(0);
  const cursorRef = useRef<HTMLDivElement>(null);
  const seq = useRef<string[]>([]);
  const commands = [
    { label: "About me", href: "#about" },
    { label: "Experience", href: "#experience" },
    { label: "Projects", href: "#projects" },
    { label: "Download resume", href: resume.resumeFile },
    { label: "Contact", href: "#contact" },
    { label: "Compile my photo", href: "compile-photo" },
  ];
  useEffect(() => {
    console.info("\n  /\\_/\\\n ( o.o )  AYUSH_THK\n  > ^ <\\n  FULL-STACK / AI\n");
  }, []);
  useEffect(() => {
    const node = cursorRef.current;
    if (!node || matchMedia("(pointer: coarse)").matches) return;
    const move = (e: PointerEvent) => {
      node.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0) translate(-50%,-50%)`;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  useEffect(() => {
    if (sessionStorage.getItem("ayush-boot")) {
      const hide = setTimeout(() => setBoot(false), 0);
      return () => clearTimeout(hide);
    }
    let p = 0;
    const id = setInterval(() => {
      p += 16;
      setBootPct(Math.min(p, 100));
      if (p >= 100) {
        clearInterval(id);
        sessionStorage.setItem("ayush-boot", "1");
        setTimeout(() => setBoot(false), 120);
      }
    }, 18);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setDecodedName(true), 900);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    let lastY = scrollY,
      lastTime = performance.now();
    const scroll = () => {
      const now = performance.now(),
        speed = Math.abs(scrollY - lastY) / Math.max(now - lastTime, 16);
      document.documentElement.style.setProperty(
        "--bit-speed",
        `${Math.max(0.45, 2.8 - speed * 1.6)}s`,
      );
      lastY = scrollY;
      lastTime = now;
      const max = document.documentElement.scrollHeight - innerHeight;
      setProgress(max > 0 ? Math.min(255, Math.round((scrollY / max) * 255)) : 0);
    };
    window.addEventListener("scroll", scroll, { passive: true });
    const initial = requestAnimationFrame(scroll);
    return () => {
      cancelAnimationFrame(initial);
      window.removeEventListener("scroll", scroll);
      document.documentElement.style.removeProperty("--bit-speed");
    };
  }, []);
  useEffect(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".job-card"));
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add("compiled");
        }),
      { rootMargin: "-42% 0px -42% 0px" },
    );
    cards.forEach((card) => io.observe(card));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      }
      if (e.key === "Escape") {
        setPalette(false);
        setRecruiter(false);
      }
      const k = [
        "ArrowUp",
        "ArrowUp",
        "ArrowDown",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "ArrowLeft",
        "ArrowRight",
        "b",
        "a",
      ];
      if (e.key === k[seq.current.length]) {
        seq.current.push(e.key);
        if (seq.current.length === k.length) {
          setFlood((v) => v + 1);
          seq.current = [];
        }
      } else seq.current = e.key === k[0] ? [e.key] : [];
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const jump = (href: string) => {
    setPalette(false);
    if (href === "compile-photo") {
      setCompileSignal((value) => value + 1);
      return;
    }
    if (href.startsWith("#"))
      document
        .querySelector(href)
        ?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
    else window.location.assign(href);
  };
  const copyEmail = async () => {
    await navigator.clipboard.writeText(resume.email);
    setToast(
      `copied → ${resume.email} · ${[...resume.email].map((c) => c.charCodeAt(0).toString(2).padStart(8, "0")).join(" ")}`,
    );
    setTimeout(() => setToast(""), 3600);
  };
  return (
    <div className={theme ? "site inverted" : "site"}>
      <div className="custom-cursor" ref={cursorRef} aria-hidden="true" />
      {boot && (
        <div className="boot" role="status">
          <div className="boot-window">
            <span>AYUSH_OS // portfolio loader</span>
            <p>&gt; indexing work history</p>
            <p>&gt; mounting selected projects</p>
            <p>&gt; compiling profile</p>
            <div className="boot-meter">
              <i style={{ width: `${bootPct}%` }} />
            </div>
            <code>{bootPct.toString(2).padStart(8, "0")}</code>
            <button
              onClick={() => {
                setBoot(false);
                sessionStorage.setItem("ayush-boot", "1");
              }}
            >
              skip ↗
            </button>
          </div>
        </div>
      )}
      <a className="skip-link" href="#main">
        skip to content
      </a>
      <header className="nav">
        <a className="brand" href="#top">
          AT<span>_</span>
        </a>
        <nav aria-label="Primary">
          <a href="#about">about</a>
          <a href="#experience">experience</a>
          <a href="#projects">projects</a>
          <a href="#contact">contact</a>
        </nav>
        <div className="nav-tools">
          <span className="scroll-byte" aria-label={`Scroll progress ${progress} of 255`}>
            {progress.toString(2).padStart(8, "0")}
          </span>
          <button
            className="icon-button"
            onClick={() => setTheme((v) => !v)}
            aria-label="Toggle inverted colors"
          >
            ◐
          </button>
          <button className="command-trigger" onClick={() => setPalette(true)}>
            <kbd>⌘ K</kbd>
          </button>
        </div>
      </header>
      <main id="main">
        <section id="top" className={`hero ${portraitReady ? "portrait-ready" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="portrait-fallback"
            src={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/portrait.jpg`}
            width="520"
            height="650"
            alt={`Portrait of ${resume.name}`}
          />
          <BinaryField
            calm={calm}
            flood={flood}
            recruiter={recruiter}
            compileSignal={compileSignal}
            onReady={setPortraitReady}
          />
          <div className="hero-scrim" />
          <div className="hero-content">
            <p className="eyebrow">
              <span className="live-dot" />
              STATUS <span className="muted">{"//"} software engineer</span>
            </p>
            <p className="terminal-line">&gt; whoami</p>
            <h1
              onMouseEnter={() => {
                setDecodedName(false);
                setTimeout(() => setDecodedName(true), 350);
              }}
              aria-label={resume.name}
            >
              <span aria-hidden="true">
                {decodedName
                  ? resume.name
                  : resume.name
                      .split("")
                      .map((c) => (c === " " ? " " : c.charCodeAt(0).toString(2).padStart(8, "0")))
                      .join(" ")}
              </span>
              <span className="cursor">█</span>
            </h1>
            <p className="hero-role">
              Software Engineer <span className="muted">@</span> Tata Consultancy Services
            </p>
            <p className="hero-lede">{resume.headline}</p>
            <div className="hero-actions">
              <a className="button button-light" href={resume.resumeFile} download>
                Download resume <span>↓</span>
              </a>
              <a className="button" href="#contact">
                Contact <span>↗</span>
              </a>
              <button className="button" onClick={() => setRecruiter(true)}>
                Recruiter mode <span>⌘</span>
              </button>
            </div>
            <div className="hero-foot">
              <span>JAVA · FULL-STACK · MICROSERVICES · AI</span>
              <span>INDIA / IST</span>
            </div>
          </div>
          <span className="field-caption">
            BINARY FIELD {"//"} {flood % 2 ? "OVERFLOW" : "LIVE"}
          </span>
        </section>
        <section className="section" id="about">
          <SectionTitle n="01">about</SectionTitle>
          <div className="bento">
            <article className="panel about-copy">
              <p className="terminal-line">&gt; whoami</p>
              <p>{resume.summary}</p>
              <p className="bracket">{`{ software: "useful", systems: "reliable" }`}</p>
            </article>
            <article className="panel stats-panel">
              <span className="panel-label">SELECTED SIGNALS</span>
              <div className="stats-grid">
                {resume.stats.map((s) => (
                  <div className="stat" key={s.label}>
                    <strong>{s.value}</strong>
                    <span>{s.label}</span>
                  </div>
                ))}
              </div>
            </article>
            <article className="panel fact-panel">
              <span className="panel-label">CURRENT NODE</span>
              <strong>Assistant Systems Engineer</strong>
              <span>Tata Consultancy Services</span>
              <span className="fact-location">{resume.location}</span>
            </article>
          </div>
        </section>
        <section className="section" id="skills">
          <SectionTitle n="02">skills</SectionTitle>
          <div className="skills-grid">
            {resume.skills.map((g, i) => (
              <article className="skill-card" key={g.category}>
                <div className="skill-head">
                  <span>
                    {String(i + 1).padStart(2, "0")} {"//"} {g.category}
                  </span>
                  <Byte />
                </div>
                <div className="tags">
                  {g.items.map((x) => (
                    <span className="tag" key={x}>
                      {x}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className="section" id="experience">
          <SectionTitle n="03">experience</SectionTitle>
          <div className="timeline">
            {resume.experience.map((job, i) => (
              <article className="timeline-item" key={job.company}>
                <div className="timeline-mark">
                  <span className="timeline-bit">{i === 0 ? "01" : "00"}</span>
                  <span className="timeline-line" />
                </div>
                <div className="job-card">
                  <div className="job-top">
                    <div>
                      <span className="panel-label">{job.dates}</span>
                      <h3>{job.role}</h3>
                      <p>
                        {job.company} <span className="muted">· {job.location}</span>
                      </p>
                    </div>
                    <span className="job-index">0{i + 1}</span>
                  </div>
                  <ul>
                    {job.bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className="section" id="projects">
          <SectionTitle n="04">selected work</SectionTitle>
          <div className="project-grid">
            {resume.projects.map((p, i) => (
              <article className={`project-card ${p.featured ? "featured" : ""}`} key={p.name}>
                <span className="project-ghost" aria-hidden="true">
                  {p.name}
                </span>
                <div className="project-top">
                  <span className="panel-label">PROJECT / 0{i + 1}</span>
                  <span className="project-symbol">↗</span>
                </div>
                <p className="project-category">{p.category}</p>
                <h3>{p.name}</h3>
                <p className="project-summary">{p.summary}</p>
                <div className="tags">
                  {p.stack.map((x) => (
                    <span className="tag" key={x}>
                      {x}
                    </span>
                  ))}
                </div>
                <div className="project-outcome">
                  <span className="panel-label">BUILD NOTES</span>
                  <p>{p.outcome}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className="section" id="education">
          <SectionTitle n="05">education & notes</SectionTitle>
          <div className="education-grid">
            {resume.education.map((e, i) => (
              <article className="education-card" key={e.school}>
                <span className="panel-label">
                  0{i + 1} {"//"} {e.dates}
                </span>
                <h3>{e.school}</h3>
                <p>{e.credential}</p>
                <div className="education-meta">
                  <span>{e.score}</span>
                  <span>{e.location}</span>
                </div>
              </article>
            ))}
          </div>
          <article className="publication panel">
            <span className="panel-label">PUBLICATION / 2023</span>
            <h3>{resume.publication.title}</h3>
            <p>{resume.publication.authors}</p>
            <span className="muted">{resume.publication.venue}</span>
          </article>
          <div className="highlight-line">
            {resume.highlights.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </section>
        <section className="section contact-section" id="contact">
          <SectionTitle n="06">contact</SectionTitle>
          <div className="contact-panel">
            <div>
              <p className="terminal-line">&gt; establish_connection()</p>
              <h2>Let’s build something useful.</h2>
              <p className="muted">Direct contact details from the resume.</p>
            </div>
            <div className="contact-details">
              <button className="contact-link" onClick={copyEmail}>
                {resume.email}
                <span>copy ↗</span>
              </button>
              <a className="contact-link" href={`tel:${resume.phone.replaceAll(" ", "")}`}>
                {resume.phone}
                <span>call ↗</span>
              </a>
              <a className="contact-link" href={resume.github} target="_blank" rel="noreferrer">
                GitHub <span>profile ↗</span>
              </a>
            </div>
          </div>
          <footer>
            <span>© {new Date().getFullYear()} AYUSH THAKOR</span>
            <span>
              BUILT WITH INTENT <span className="cursor small">█</span>
            </span>
            <a href="#top">BACK TO TOP ↑</a>
          </footer>
        </section>
      </main>
      <div className="recruiter-toggle">
        <button onClick={() => setCalm((v) => !v)} aria-pressed={calm}>
          Motion {calm ? "off" : "on"}
        </button>
        <button onClick={() => setRecruiter(true)}>Recruiter summary ↗</button>
      </div>
      {palette && (
        <div className="modal-scrim" onClick={() => setPalette(false)}>
          <section
            className="command-palette"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveCmd((v) => (v + 1) % commands.length);
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveCmd((v) => (v + commands.length - 1) % commands.length);
              }
              if (e.key === "Enter") jump(commands[activeCmd].href);
            }}
          >
            <div className="palette-input">
              <span>⌕</span>
              <span>Search sections and actions...</span>
              <kbd>ESC</kbd>
            </div>
            {commands.map((c, i) => (
              <button
                className={activeCmd === i ? "active" : ""}
                key={c.href}
                onMouseEnter={() => setActiveCmd(i)}
                onClick={() => jump(c.href)}
              >
                <span>{c.label}</span>
                <span>{c.href.startsWith("#") ? c.href : "↗"}</span>
              </button>
            ))}
          </section>
        </div>
      )}
      {recruiter && (
        <div className="modal-scrim" onClick={() => setRecruiter(false)}>
          <section
            className="recruiter-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="recruiter-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-button"
              onClick={() => setRecruiter(false)}
              aria-label="Close recruiter summary"
            >
              ×
            </button>
            <span className="panel-label">RECRUITER MODE / ONE SCREEN</span>
            <h2 id="recruiter-title">{resume.name}</h2>
            <p className="recruiter-role">
              {resume.role} · {resume.experience[0].role} at {resume.experience[0].company}
            </p>
            <div className="recruiter-facts">
              <div>
                <span>LOCATION</span>
                <strong>{resume.location}</strong>
              </div>
              <div>
                <span>CAREER</span>
                <strong>Assistant Systems Engineer since February 2025 · earlier engineering and teaching roles</strong>
              </div>
              <div>
                <span>TOP SKILLS</span>
                <strong>
                  Java · Spring Boot · REST APIs · Oracle SQL · Angular · AI workflows
                </strong>
              </div>
              <div>
                <span>CONTACT</span>
                <strong>
                  {resume.email} · {resume.phone}
                </strong>
              </div>
            </div>
            <div className="hero-actions">
              <a className="button button-light" href={resume.resumeFile} download>
                Download resume ↓
              </a>
              <button
                className="button"
                onClick={() => {
                  setRecruiter(false);
                  jump("#contact");
                }}
              >
                Contact ↗
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button aria-label="Dismiss" onClick={() => setToast("")}>
            {" "}
            ×
          </button>
        </div>
      )}
    </div>
  );
}
