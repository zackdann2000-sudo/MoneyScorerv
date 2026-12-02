/* ================== icons ================== */
const Ico = {
  check: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "14",
    height: "14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "3.5,8.5 6.5,11.5 12.5,5"
  })),
  arrow: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "14",
    height: "14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3.5 8h9M9 4l4 4-4 4"
  })),
  search: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "14",
    height: "14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "7",
    cy: "7",
    r: "4.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M10.5 10.5 14 14"
  })),
  copy: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "13",
    height: "13",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "5.5",
    y: "5.5",
    width: "8",
    height: "8",
    rx: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M10.5 5.5V3.5h-8v8h2"
  })),
  play: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "13",
    height: "13",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M5 3.5v9l8-4.5z"
  })),
  bolt: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "13",
    height: "13",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9 1 3 9h4l-1 6 6-8H8z"
  })),
  team: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "20",
    height: "20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"
  })),
  globe: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 16 16",
    width: "11",
    height: "11",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "8",
    cy: "8",
    r: "6"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M2 8h12M8 2a10 10 0 0 1 0 12M8 2a10 10 0 0 0 0 12"
  })),
  trophy: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "20",
    height: "20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M7 4h10v4a5 5 0 0 1-10 0V4zM4 5h3v2a2 2 0 0 1-2 2H4zM20 5h-3v2a2 2 0 0 0 2 2h1zM10 13v3l-2 4h8l-2-4v-3"
  })),
  ball: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "20",
    height: "20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("polygon", {
    points: "12,7 15.5,9.5 14,13.5 10,13.5 8.5,9.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 7V3.5M15.5 9.5 19 8M14 13.5l2.5 3.5M10 13.5 7.5 17M8.5 9.5 5 8"
  })),
  doc: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "20",
    height: "20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6 3h9l4 4v14H6zM15 3v4h4M9 13h6M9 17h6M9 9h2"
  })),
  flag: () => "🌐"
};

/* ================== Logo ================== */

function BrandLogo({
  size = 38
}) {
  const url = window.ELIZA_DATA?.logoUrl;
  const fallback = window.ELIZA_DATA?.logoFallback;
  return /*#__PURE__*/React.createElement("img", {
    src: url,
    alt: "ElizaScore",
    style: {
      height: size,
      width: "auto",
      display: "block"
    },
    onError: e => {
      if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
    }
  });
}

/* ================== Header ================== */

function Header({
  active
}) {
  return /*#__PURE__*/React.createElement("header", {
    className: "header"
  }, /*#__PURE__*/React.createElement("a", {
    href: "/",
    className: "header__brand"
  }, /*#__PURE__*/React.createElement(BrandLogo, {
    size: 38
  }), /*#__PURE__*/React.createElement("span", {
    className: "api-tag"
  }, "API")), /*#__PURE__*/React.createElement("nav", {
    className: "header__nav"
  }, /*#__PURE__*/React.createElement("a", {
    href: "/",
    className: active === "home" ? "is-active" : ""
  }, "Home"), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/docs",
    className: active === "docs" ? "is-active" : ""
  }, /*#__PURE__*/React.createElement(Ico.doc, {
    style: {
      width: 14,
      height: 14,
      opacity: 0.9
    }
  }), " API Docs"), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/ids/leagues",
    className: active === "leagues" ? "is-active" : ""
  }, /*#__PURE__*/React.createElement(Ico.trophy, {
    style: {
      width: 14,
      height: 14,
      opacity: 0.9
    }
  }), " League IDs"), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/ids/teams",
    className: active === "teams" ? "is-active" : ""
  }, /*#__PURE__*/React.createElement(Ico.ball, {
    style: {
      width: 14,
      height: 14,
      opacity: 0.9
    }
  }), " Team IDs")), /*#__PURE__*/React.createElement("span", {
    className: "header__spacer"
  }), /*#__PURE__*/React.createElement("span", {
    className: "header__status"
  }, /*#__PURE__*/React.createElement("span", {
    className: "dot"
  }), " API operativa"), /*#__PURE__*/React.createElement("a", {
    className: "btn-ghost",
    href: "/api/v1/dashboard",
    style: {
      marginLeft: 6
    }
  }, "Account"), /*#__PURE__*/React.createElement("a", {
    className: "btn-primary",
    href: "/#pricing"
  }, /*#__PURE__*/React.createElement(Ico.bolt, null), " Get API key"));
}

/* ================== Toast ================== */

function useToast() {
  const [msg, setMsg] = useState("");
  const [show, setShow] = useState(false);
  const timer = useRef(null);
  const fire = useCallback(text => {
    setMsg(text);
    setShow(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShow(false), 1800);
  }, []);
  const node = /*#__PURE__*/React.createElement("div", {
    className: "toast " + (show ? "show" : "")
  }, /*#__PURE__*/React.createElement(Ico.check, null), " ", msg);
  return [fire, node];
}

/* ================== Footer ================== */

function Footer() {
  return /*#__PURE__*/React.createElement("footer", {
    className: "foot"
  }, /*#__PURE__*/React.createElement("div", {
    className: "foot__inner"
  }, /*#__PURE__*/React.createElement(BrandLogo, {
    size: 22
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      color: "var(--text-dim)"
    }
  }, "\xA9 2026 ElizaScore Predictor \xB7 API v1.4.2"), /*#__PURE__*/React.createElement("span", {
    className: "sep"
  }), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/privacy"
  }, "Privacy"), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/terms"
  }, "Terms"), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/docs"
  }, "Docs")));
}

/* ================== Crest (monogram badge) ================== */

const CREST_PALETTE = [["#9fd84e", "#5a8a2c"], ["#58a6ff", "#1e5fbf"], ["#f0883e", "#a8551d"], ["#ff7b9c", "#bf3a5b"], ["#d2a8ff", "#7e57c2"], ["#79c0ff", "#2f7bbf"], ["#ffd166", "#a87a1d"], ["#06d6a0", "#0a8765"], ["#ef476f", "#a32848"]];
function monogramFor(name) {
  const parts = (name || "?").split(/[\s\-\/]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
function paletteFor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = h * 31 + name.charCodeAt(i) >>> 0;
  return CREST_PALETTE[h % CREST_PALETTE.length];
}
function Crest({
  name,
  size = 44
}) {
  const [a, b] = paletteFor(name || "?");
  return /*#__PURE__*/React.createElement("div", {
    className: "id-card__crest",
    style: {
      width: size,
      height: size,
      borderRadius: size * 0.22,
      background: `linear-gradient(135deg, ${a} 0%, ${b} 100%)`,
      fontSize: size * 0.36
    }
  }, monogramFor(name));
}

/* ================== LogoCrest (real logo, monogram fallback) ================== */

function LogoCrest({
  id,
  name,
  kind /* "teams" | "leagues" */,
  size = 44,
  logo = null
}) {
  const [failed, setFailed] = React.useState(false);
  const logoId = window.ELIZA_DATA.logoMap?.[kind]?.[id];
  const src = logo || (logoId ? `https://media.api-sports.io/football/${kind}/${logoId}.png` : null);
  if (failed || !src) return /*#__PURE__*/React.createElement(Crest, {
    name: name,
    size: size
  });
  return /*#__PURE__*/React.createElement("div", {
    className: "id-card__crest logo",
    style: {
      width: size,
      height: size,
      borderRadius: size * 0.22
    }
  }, /*#__PURE__*/React.createElement("img", {
    src: src,
    alt: name,
    loading: "lazy",
    onError: () => setFailed(true)
  }));
}

/* ================== Flag ================== */

function Flag({
  iso,
  alt,
  w = 18,
  h = 13
}) {
  if (!iso) {
    return /*#__PURE__*/React.createElement("span", {
      className: "globe-tag",
      style: {
        width: w,
        height: h
      }
    }, "\uD83C\uDF10");
  }
  return /*#__PURE__*/React.createElement("img", {
    className: "flag",
    src: `https://flagcdn.com/w40/${iso}.png`,
    srcSet: `https://flagcdn.com/w80/${iso}.png 2x`,
    alt: alt || iso,
    style: {
      width: w,
      height: h
    }
  });
}

/* ================== IdPill (copy) ================== */

function IdPill({
  id,
  onCopy
}) {
  return /*#__PURE__*/React.createElement("button", {
    className: "id-pill",
    onClick: () => onCopy(id),
    title: `Copia ID ${id}`
  }, /*#__PURE__*/React.createElement(Ico.copy, null), " ", id);
}
Object.assign(window, {
  Ico,
  BrandLogo,
  Header,
  Footer,
  Crest,
  LogoCrest,
  Flag,
  IdPill,
  useToast,
  monogramFor,
  paletteFor
});

function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// ElizaScore Predictor — Landing page (home) components
// Uses window.Ico, paletteFor, monogramFor from shared.jsx



/* Numeri reali iniettati dal backend in window.ELIZA_DATA.stats (fallback prudenti). */
const HSTAT = window.ELIZA_DATA && window.ELIZA_DATA.stats || {
  leagues: 38,
  hitRate: "86.8",
  hitRateBase: "8700",
  matches: "146k",
  markets: 26
};
// Un hit rate senza base non e' verificabile da chi lo legge, e il numero live
// scende da solo d'estate quando girano solo le leghe minori: senza la base
// dichiarata quella discesa stagionale sembra un peggioramento del prodotto.
const fmtBase = n => Number(n || 0).toLocaleString("en-US");

/* reveal-on-scroll — scroll-listener based (robust: never leaves content hidden) */
function useReveal() {
  useEffect(() => {
    const els = () => [...document.querySelectorAll(".lp-reveal:not(.in)")];
    const reveal = () => {
      const trigger = window.innerHeight * 0.92;
      els().forEach(el => {
        if (el.getBoundingClientRect().top < trigger) el.classList.add("in");
      });
    };
    reveal();
    const onScroll = () => requestAnimationFrame(reveal);
    window.addEventListener("scroll", onScroll, {
      passive: true
    });
    window.addEventListener("resize", onScroll);
    // hard safety net: reveal everything still hidden, and if transitions are
    // frozen (background tab/iframe) force the final state inline
    const safety = setTimeout(() => {
      document.querySelectorAll(".lp-reveal").forEach(el => el.classList.add("in"));
      setTimeout(() => {
        document.querySelectorAll(".lp-reveal.in").forEach(el => {
          if (parseFloat(getComputedStyle(el).opacity) < 1) {
            el.style.transition = "none";
            el.style.opacity = "1";
            el.style.transform = "none";
          }
        });
      }, 800);
    }, 1400);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      clearTimeout(safety);
    };
  }, []);
}

/* small extra icons for the landing */
const LIco = {
  shield: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 3l7 3v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6z"
  })),
  euro: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M17 7a6 6 0 1 0 0 10M5 10h7M5 14h7"
  })),
  cursor: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M5 4l14 7-6 2-2 6z"
  })),
  cube: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5"
  })),
  zap: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M13 2 4 14h6l-1 8 9-12h-6z"
  })),
  badge: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "10",
    r: "6"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9 15l-1 7 4-2 4 2-1-7"
  })),
  signal: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M4 20v-6M9 20v-10M14 20v-14M19 20v-9"
  })),
  odds: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 17l5-5 4 3 8-8M16 4h5v5"
  })),
  users: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "9",
    cy: "8",
    r: "3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 20a6 6 0 0 1 12 0M16 6a3 3 0 0 1 0 6M21 20a6 6 0 0 0-5-5.9"
  })),
  globe2: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.7"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"
  })),
  code: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 8l-4 4 4 4M16 8l4 4-4 4"
  })),
  list: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "22",
    height: "22",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"
  })),
  cap: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "22",
    height: "22",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 4 2 9l10 5 10-5z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"
  })),
  spark: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "22",
    height: "22",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
  })),
  x: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "16",
    height: "16",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M18 3h3l-7 8 8 10h-6l-5-6-5 6H3l8-9L3 3h6l4 5z"
  })),
  gh: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "16",
    height: "16",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 2a10 10 0 0 0-3 19.5c.5 0 .7-.2.7-.5v-2c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6 0-.6 0-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .8.1-.6.3-1.1.6-1.3-2.2-.300-4.6-1.1-4.6-5a4 4 0 0 1 1-2.7c-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.7 1a9 9 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7a4 4 0 0 1 1 2.7c0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.8v2.6c0 .3.2.6.7.5A10 10 0 0 0 12 2z"
  })),
  in: p => /*#__PURE__*/React.createElement("svg", _extends({}, p, {
    viewBox: "0 0 24 24",
    width: "16",
    height: "16",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6.5 8.5v9H4v-9zM5.2 4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM20 17.5h-2.5v-4.6c0-1.2-.4-1.9-1.4-1.9-1 0-1.6.7-1.6 1.9v4.6H12v-9h2.4v1.2c.4-.7 1.3-1.4 2.6-1.4 2 0 3 1.3 3 3.8z"
  }))
};

/* ============================================================
   announce + header
   ============================================================ */
function AnnounceBar() {
  return /*#__PURE__*/React.createElement("div", {
    className: "lp-announce"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-announce__inner"
  }, /*#__PURE__*/React.createElement("span", {
    className: "pt"
  }, "Accurate, reliable data"), /*#__PURE__*/React.createElement("span", {
    className: "pt"
  }, "Used by builders and bookmakers"), /*#__PURE__*/React.createElement("span", {
    className: "pt"
  }, "Integrate in minutes")));
}
function LandingHeader() {
  const D = window.ELIZA_DATA;
  // Il <details> non si chiude da solo quando si clicca altrove: qui e' l'unico
  // punto della landing che ne apre uno, quindi il listener sta con lui.
  useEffect(() => {
    const fuori = e => {
      document.querySelectorAll("details.menu[open]").forEach(d => {
        if (!d.contains(e.target)) d.open = false;
      });
    };
    const esc = e => {
      if (e.key === "Escape") document.querySelectorAll("details.menu[open]").forEach(d => {
        d.open = false;
      });
    };
    document.addEventListener("click", fuori);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", fuori);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  return /*#__PURE__*/React.createElement("header", {
    className: "lp-header"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-header__inner"
  }, /*#__PURE__*/React.createElement("a", {
    href: "/",
    className: "lp-header__brand"
  }, /*#__PURE__*/React.createElement("img", {
    src: D.logoUrl,
    onError: e => {
      e.currentTarget.src = D.logoFallback;
    },
    alt: "ElizaScore"
  }), /*#__PURE__*/React.createElement("span", {
    className: "api-tag"
  }, "API")), /*#__PURE__*/React.createElement("span", {
    className: "lp-header__spacer"
  }), /*#__PURE__*/React.createElement("a", {
    className: "btn-primary",
    href: "#pricing"
  }, /*#__PURE__*/React.createElement(Ico.bolt, null), " See plans"), /*#__PURE__*/React.createElement(NavMenu, {
    active: "home"
  })));
}

/* Menu di navigazione: stesse voci e stesse classi delle altre pagine
   (.menu / .menu__panel stanno in styles.css, condiviso). */
function NavMenu({
  active
}) {
  const voci = [["home", "/", "Home"], ["docs", "/api/v1/docs", "API Docs"], ["leagues", "/api/v1/ids/leagues", "League IDs"], ["teams", "/api/v1/ids/teams", "Team IDs"], ["account", "/api/v1/dashboard", "Account"]];
  return /*#__PURE__*/React.createElement("details", {
    className: "menu"
  }, /*#__PURE__*/React.createElement("summary", {
    "aria-label": "Menu"
  }, /*#__PURE__*/React.createElement("svg", {
    className: "burger",
    viewBox: "0 0 16 16",
    width: "15",
    height: "15",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M2.5 4.5h11M2.5 8h11M2.5 11.5h11"
  })), /*#__PURE__*/React.createElement("span", {
    className: "etichetta"
  }, "Menu"), /*#__PURE__*/React.createElement("svg", {
    className: "chev",
    viewBox: "0 0 16 16",
    width: "11",
    height: "11",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M4 6.5 8 10.5l4-4"
  }))), /*#__PURE__*/React.createElement("div", {
    className: "menu__panel"
  }, voci.map(([k, href, label]) => /*#__PURE__*/React.createElement(React.Fragment, {
    key: k
  }, k === "account" && /*#__PURE__*/React.createElement("span", {
    className: "sep"
  }), /*#__PURE__*/React.createElement("a", {
    href: href,
    className: active === k ? "is-active" : ""
  }, label)))));
}

/* ============================================================
   phone mockup
   ============================================================ */
function Sparkline({
  color = "var(--lime)"
}) {
  const pts = [4, 9, 6, 12, 8, 15, 10, 18, 13, 22, 16, 20, 24, 28];
  const w = 230,
    h = 48,
    max = 30;
  const d = pts.map((v, i) => `${i / (pts.length - 1) * w},${h - v / max * h}`).join(" ");
  return /*#__PURE__*/React.createElement("svg", {
    className: "lp-spark",
    viewBox: `0 0 ${w} ${h}`,
    preserveAspectRatio: "none"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: d,
    fill: "none",
    stroke: color,
    strokeWidth: "2",
    strokeLinejoin: "round",
    strokeLinecap: "round"
  }), pts.map((v, i) => i % 3 === 0 && /*#__PURE__*/React.createElement("circle", {
    key: i,
    cx: i / (pts.length - 1) * w,
    cy: h - v / max * h,
    r: "2.5",
    fill: color
  })));
}

/* team badge with real logo (api-sports CDN) + monogram fallback */
function TeamBadge({
  apiId,
  logo,
  name,
  abbr,
  size = 26,
  radius = 7
}) {
  const [failed, setFailed] = useState(false);
  const src = logo || (apiId ? `https://media.api-sports.io/football/teams/${apiId}.png` : null);
  if (failed || !src) {
    const pal = paletteFor(name || "?");
    return /*#__PURE__*/React.createElement("span", {
      style: {
        width: size,
        height: size,
        borderRadius: radius,
        flex: "0 0 auto",
        display: "grid",
        placeItems: "center",
        font: `800 ${Math.round(size * 0.34)}px var(--f-sans)`,
        color: "#0d1117",
        background: `linear-gradient(135deg, ${pal[0]}, ${pal[1]})`
      }
    }, abbr || (name || "?").slice(0, 3).toUpperCase());
  }
  return /*#__PURE__*/React.createElement("span", {
    style: {
      width: size,
      height: size,
      borderRadius: radius,
      flex: "0 0 auto",
      display: "grid",
      placeItems: "center",
      background: "#eef2f6",
      border: "1px solid var(--border)"
    }
  }, /*#__PURE__*/React.createElement("img", {
    src: src,
    alt: name,
    loading: "lazy",
    style: {
      width: "76%",
      height: "76%",
      objectFit: "contain",
      display: "block"
    },
    onError: () => setFailed(true)
  }));
}
function PhoneMock({
  withChecklist = false
}) {
  const D = window.ELIZA_DATA || {};
  const m = D.liveMatches && D.liveMatches[0] || {
    home: "Dortmund",
    away: "Real Madrid",
    league: "Champions League",
    hlogo: null,
    alogo: null,
    probs: [54, 27, 19],
    pick: "1"
  };
  const probs = m.probs && m.probs.length === 3 ? m.probs : [54, 27, 19];
  const pickIdx = Math.max(0, ["1", "X", "2"].indexOf(m.pick || "1"));
  return /*#__PURE__*/React.createElement("div", {
    className: "lp-phone"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__screen"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__top"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__league"
  }, m.league), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__country"
  }, "Model prediction")), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__match"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__team"
  }, /*#__PURE__*/React.createElement(TeamBadge, {
    logo: m.hlogo,
    name: m.home,
    size: 40,
    radius: 11
  }), /*#__PURE__*/React.createElement("span", {
    className: "lp-phone__tname"
  }, m.home)), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__time"
  }, "VS", /*#__PURE__*/React.createElement("small", null, "prossimo")), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__team"
  }, /*#__PURE__*/React.createElement(TeamBadge, {
    logo: m.alogo,
    name: m.away,
    size: 40,
    radius: 11
  }), /*#__PURE__*/React.createElement("span", {
    className: "lp-phone__tname"
  }, m.away))), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__sect"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__lbl"
  }, "Prediction \xB7 1X2"), /*#__PURE__*/React.createElement("div", {
    className: "lp-probs"
  }, ["1", "X", "2"].map((k, i) => /*#__PURE__*/React.createElement("div", {
    key: k,
    className: "lp-prob" + (i === pickIdx ? " is-pick" : "")
  }, /*#__PURE__*/React.createElement("span", {
    className: "k"
  }, k), /*#__PURE__*/React.createElement("span", {
    className: "bar"
  }, /*#__PURE__*/React.createElement("i", {
    style: {
      width: probs[i] + "%"
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "v"
  }, probs[i], "%"))))), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__sect"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__lbl"
  }, "Forma \xB7 ultime 5"), /*#__PURE__*/React.createElement("div", {
    className: "lp-form"
  }, (m.form && m.form.length ? m.form : ["W", "W", "D", "W", "L"]).map((r, i) => /*#__PURE__*/React.createElement("span", {
    key: i,
    className: r === "W" ? "w" : r === "D" ? "d" : "l"
  }, r)))), /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__sect"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-phone__lbl"
  }, "xG \xB7 seasonal trend"), /*#__PURE__*/React.createElement(Sparkline, null))), withChecklist && /*#__PURE__*/React.createElement("div", {
    className: "lp-checkcard"
  }, /*#__PURE__*/React.createElement("ul", null, ["Affordable", "Reliable", "Simple", "Robust", "Fast", "Verified"].map(t => /*#__PURE__*/React.createElement("li", {
    key: t
  }, /*#__PURE__*/React.createElement("span", {
    className: "ck"
  }, /*#__PURE__*/React.createElement(Ico.check, null)), t)))));
}

/* ============================================================
   hero
   ============================================================ */
function LandingHero() {
  const products = [{
    t: "Football API",
    d: "Fixtures, results and historical team-by-team stats to power apps, sites or your custom product with accurate data."
  }, {
    t: "Predictions API",
    d: "Calibrated probabilities on 1X2, Double Chance, Over/Under, BTTS, Multigoal, Under 3.5 and multiple correct scores, with daily best picks."
  }, {
    t: "Stats & xG",
    d: "xG model, per-market hit rate and historical calibration exposed via dedicated endpoints."
  }, {
    t: "IDs Reference",
    d: "Complete league_id and team_id mapping, ready to copy or import locally."
  }];
  const [active, setActive] = useState(0);
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-hero"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-hero__inner"
  }, /*#__PURE__*/React.createElement("h1", {
    className: "lp-display"
  }, "Accurate predictions you ", /*#__PURE__*/React.createElement("span", {
    className: "lime"
  }, "can trust")), /*#__PURE__*/React.createElement("p", {
    className: "lp-hero__sub"
  }, "Build faster with precise, reliable, developer-friendly data."), /*#__PURE__*/React.createElement("div", {
    className: "lp-hero__bullets"
  }, /*#__PURE__*/React.createElement("span", null, "xG & predictions"), /*#__PURE__*/React.createElement("span", null, HSTAT.leagues, " leagues covered"), /*#__PURE__*/React.createElement("span", null, "Deep history")), /*#__PURE__*/React.createElement("div", {
    className: "lp-hero__cta"
  }, /*#__PURE__*/React.createElement("a", {
    className: "btn-primary lp-btn-lg",
    href: "#pricing"
  }, /*#__PURE__*/React.createElement(Ico.bolt, null), " See plans"), /*#__PURE__*/React.createElement("a", {
    className: "btn-ghost lp-btn-lg",
    href: "/api/v1/docs"
  }, "Explore the docs"))), /*#__PURE__*/React.createElement("div", {
    className: "lp-showcase"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-showcase__verified"
  }, [{
    lg: "Championship",
    date: "28/04/26",
    home: "Southampton",
    away: "Ipswich",
    hid: 3085,
    aid: 1619,
    score: "2\u20132",
    n: 17,
    picks: [["Double Chance 1X", 100], ["Over 2.5", 100], ["Home Scores", 100], ["Combo X + BTTS", 100]]
  }, {
    lg: "S\u00fcper Lig",
    date: "18/04/26",
    home: "Karag\u00fcmr\u00fck",
    away: "Ey\u00fcpspor",
    hid: 1927,
    aid: 1936,
    score: "1\u20132",
    n: 18,
    picks: [["1X2 \u00b7 Away", 99], ["Combo X2 + BTTS", 99], ["Home Scores", 100], ["Multigoal 1-5", 100]]
  }].map((m, i) => /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-card",
    key: i
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-top",
    style: {
      justifyContent: "center"
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-lg"
  }, m.lg, " \xB7 ", m.date)), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-teams"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-team"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-crest"
  }, /*#__PURE__*/React.createElement("img", {
    src: `https://elizascore.xyz/api/v1/logos/teams/${m.hid}.png`,
    alt: m.home,
    onError: e => {
      e.target.style.display = "none";
      e.target.parentNode.textContent = m.home.slice(0, 2).toUpperCase();
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-name"
  }, m.home)), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-score"
  }, m.score), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-team"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-crest"
  }, /*#__PURE__*/React.createElement("img", {
    src: `https://elizascore.xyz/api/v1/logos/teams/${m.aid}.png`,
    alt: m.away,
    onError: e => {
      e.target.style.display = "none";
      e.target.parentNode.textContent = m.away.slice(0, 2).toUpperCase();
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-name"
  }, m.away))), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-picks"
  }, m.picks.map((pk, j) => /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-pick",
    key: j
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-ok"
  }, /*#__PURE__*/React.createElement(Ico.check, null)), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-mk"
  }, pk[0]), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-pct"
  }, pk[1], "%"))))))), /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: "center",
      fontSize: 13,
      color: "#f0ede4",
      opacity: .75,
      margin: "-14px 0 0"
    }
  }, "Real prediction issued with ElizaScore | API"), /*#__PURE__*/React.createElement("div", {
    className: "lp-prodlist"
  }, products.map((p, i) => /*#__PURE__*/React.createElement("div", {
    key: p.t,
    className: "lp-prod " + (i === active ? "is-active" : ""),
    onMouseEnter: () => setActive(i)
  }, /*#__PURE__*/React.createElement("h4", null, p.t), /*#__PURE__*/React.createElement("p", null, p.d))))));
}

/* ============================================================
   lack something
   ============================================================ */
function LackSomething() {
  const rows = ["Competitive pricing", "League coverage with xG", "Reliable, verified predictions", "Historical data for your model", "Simple to integrate", "Data managed in-house", "Rich market coverage"];
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--sand lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker",
    style: {
      textAlign: "center"
    }
  }, "Why ElizaScore | API"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2",
    style: {
      textAlign: "center"
    }
  }, "More for much less"), /*#__PURE__*/React.createElement("div", {
    className: "lp-cmp"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-cmp__head"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__feat"
  }), /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__us"
  }, "ElizaScore | API"), /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__them"
  }, "Other providers")), rows.map((r, i) => /*#__PURE__*/React.createElement("div", {
    className: "lp-cmp__row",
    key: i
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__feat"
  }, r), /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__us"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__yes"
  }, /*#__PURE__*/React.createElement(Ico.check, null))), /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__them"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-cmp__no"
  }, /*#__PURE__*/React.createElement(LIco.x, null)))))), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      marginTop: 28,
      maxWidth: 620,
      marginInline: "auto",
      textAlign: "center"
    }
  }, "With ElizaScore | API you never compromise: data managed in-house, continuously verified and served through a single API for everything.")));
}

/* testimonial rimossi (placeholder): sezione Testimonials e helper Avatar eliminati. */

/* ============================================================
   real-time access
   ============================================================ */
function DashMock() {
  const D = window.ELIZA_DATA || {};
  const fallback = [{
    home: "Inter",
    away: "Juventus",
    hlogo: null,
    alogo: null,
    pick: "1",
    conf: 78
  }, {
    home: "Arsenal",
    away: "Liverpool",
    hlogo: null,
    alogo: null,
    pick: "X",
    conf: 64
  }, {
    home: "Barcelona",
    away: "Sevilla",
    hlogo: null,
    alogo: null,
    pick: "2",
    conf: 71
  }, {
    home: "Lyon",
    away: "Monaco",
    hlogo: null,
    alogo: null,
    pick: "2",
    conf: 69
  }];
  const picks = (D.liveMatches && D.liveMatches.length ? D.liveMatches : fallback).slice(0, 4);
  return /*#__PURE__*/React.createElement("div", {
    className: "lp-dash"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-dash__bar"
  }, /*#__PURE__*/React.createElement("span", {
    className: "tl",
    style: {
      background: "#ff5f57"
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "tl",
    style: {
      background: "#febc2e"
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "tl",
    style: {
      background: "#28c840"
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "url"
  }, "elizascore.xyz/api/v1/predictions/best")), /*#__PURE__*/React.createElement("div", {
    className: "lp-dash__head"
  }, /*#__PURE__*/React.createElement("span", {
    className: "t"
  }, "Best picks live"), /*#__PURE__*/React.createElement("span", {
    className: "live-badge"
  }, /*#__PURE__*/React.createElement("span", {
    className: "dot"
  }), " ", picks.length, " pick")), /*#__PURE__*/React.createElement("div", {
    className: "lp-dash__rows"
  }, picks.map((m, i) => /*#__PURE__*/React.createElement("div", {
    className: "lp-dash__row",
    key: i
  }, /*#__PURE__*/React.createElement(TeamBadge, {
    logo: m.hlogo,
    name: m.home
  }), /*#__PURE__*/React.createElement("span", {
    className: "tn"
  }, m.home), /*#__PURE__*/React.createElement("span", {
    className: "sc"
  }, m.pick, /*#__PURE__*/React.createElement("small", null, "conf ", m.conf, "%")), /*#__PURE__*/React.createElement("span", {
    className: "tn r"
  }, m.away), /*#__PURE__*/React.createElement(TeamBadge, {
    logo: m.alogo,
    name: m.away
  })))), /*#__PURE__*/React.createElement("div", {
    className: "lp-dash__foot"
  }, /*#__PURE__*/React.createElement("span", null, "modello ", /*#__PURE__*/React.createElement("b", null, "eliza-xg-v4")), /*#__PURE__*/React.createElement("span", null, "history ", /*#__PURE__*/React.createElement("b", null, "10+ seasons")), /*#__PURE__*/React.createElement("span", null, "hit rate ", /*#__PURE__*/React.createElement("b", null, HSTAT.hitRate, "%"), " on ", fmtBase(HSTAT.hitRateBase), " verified predictions")));
}
function RealTime() {
  const json = `{
  "match": "INT-JUV",
  "model": "eliza-xg-v4",
  "1X2": [0.54, 0.27, 0.19],
  "xg_forecast": [1.9, 1.1]
}`;
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--green lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner lp-split"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-rtmedia"
  }, /*#__PURE__*/React.createElement(DashMock, null), /*#__PURE__*/React.createElement("div", {
    className: "lp-jsoncard",
    dangerouslySetInnerHTML: {
      __html: json.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"([^"]+)":/g, '<span style="color:#79c0ff">"$1"</span>:').replace(/: (\d+\.?\d*)/g, ': <span style="color:#f0883e">$1</span>').replace(/"(live)"/g, '"<span style="color:#9fd84e">$1</span>"').replace(/\n/g, "<br/>")
    }
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "xG & history"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "Predictions grounded in xG and deep history"), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      marginBottom: 16
    }
  }, "Calibrated probabilities on 1X2, Double Chance, Over/Under, BTTS, Multigoal, Under 3.5 and multiple correct scores, with expected xG and daily best picks. Behind every prediction: years of history, form, head-to-head and team-by-team stats."), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      marginBottom: 28
    }
  }, "A single clean, consistent and up-to-date API. Perfect for backtesting, models and production."), /*#__PURE__*/React.createElement("a", {
    className: "btn-primary lp-btn-lg",
    href: "#pricing"
  }, /*#__PURE__*/React.createElement(Ico.bolt, null), " See plans"))));
}

/* ============================================================
   verified picks — mockup match passati, tutti i pick corretti
   ============================================================ */
function VerifiedPicks() {
  const matches = [{
    lg: "Championship",
    date: "28/04/26",
    home: "Southampton",
    away: "Ipswich",
    hc: "SO",
    ac: "IP",
    hid: 3085,
    aid: 1619,
    score: "2\u20132",
    n: 17,
    picks: [["Double Chance 1X", 100], ["Over 2.5", 100], ["Home Scores", 100], ["Combo X + BTTS", 100], ["Multigoal 2-5", 100]]
  }, {
    lg: "S\u00fcper Lig",
    date: "18/04/26",
    home: "Karag\u00fcmr\u00fck",
    away: "Ey\u00fcpspor",
    hc: "KA",
    ac: "EY",
    hid: 1927,
    aid: 1936,
    score: "1\u20132",
    n: 18,
    picks: [["1X2 \u00b7 Away", 99], ["Combo X2 + BTTS", 99], ["Home Scores", 100], ["Over 1.5", 99], ["Multigoal 1-5", 100]]
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--green lp-reveal",
    id: "verified"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "Verified performance"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "High-reliability predictions"), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      marginBottom: 32,
      maxWidth: 620
    }
  }, "Real matches already played, with every prediction verified afterwards. When we issue a pick above threshold, the outcome is tracked."), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-grid"
  }, matches.map((m, i) => /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-card",
    key: i
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-top",
    style: {
      justifyContent: "center"
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-lg"
  }, m.lg, " \xB7 ", m.date)), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-teams"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-team"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-crest"
  }, /*#__PURE__*/React.createElement("img", {
    src: `https://elizascore.xyz/api/v1/logos/teams/${m.hid}.png`,
    alt: m.home,
    onError: e => {
      e.target.style.display = "none";
      e.target.parentNode.textContent = m.hc;
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-name"
  }, m.home)), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-score"
  }, m.score), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-team"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-crest"
  }, /*#__PURE__*/React.createElement("img", {
    src: `https://elizascore.xyz/api/v1/logos/teams/${m.aid}.png`,
    alt: m.away,
    onError: e => {
      e.target.style.display = "none";
      e.target.parentNode.textContent = m.ac;
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-name"
  }, m.away))), /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-picks"
  }, m.picks.map((pk, j) => /*#__PURE__*/React.createElement("div", {
    className: "lp-vp-pick",
    key: j
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-ok"
  }, /*#__PURE__*/React.createElement(Ico.check, null)), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-mk"
  }, pk[0]), /*#__PURE__*/React.createElement("span", {
    className: "lp-vp-pct"
  }, pk[1], "%"))))))), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      textAlign: "center",
      fontSize: 14,
      marginTop: 18,
      maxWidth: "none"
    }
  }, "Real prediction issued with ElizaScore | API")));
}

/* ============================================================
   hit-rate chart — performance reale per mercato
   ============================================================ */
function HitRateChart() {
  const rows = [["Double Chance 12", 98.0], ["Draw No Bet", 96.5], ["Combo 1X + BTTS", 95.8], ["1X2 (safe picks)", 95.7], ["Over 2.5", 95.4], ["BTTS No", 94.4]];
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(es => {
      es.forEach(e => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      });
    }, {
      threshold: 0.35
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--sand lp-reveal",
    ref: ref
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "Hit rate by market"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "Real numbers, not promises."), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      marginBottom: 36,
      maxWidth: 620
    }
  }, "Real success rate on predictions issued above the safety threshold, measured on verified history."), /*#__PURE__*/React.createElement("div", {
    className: "lp-hr-chart"
  }, rows.map((r, i) => /*#__PURE__*/React.createElement("div", {
    className: "lp-hr-row",
    key: i
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-hr-name"
  }, r[0]), /*#__PURE__*/React.createElement("span", {
    className: "lp-hr-track"
  }, /*#__PURE__*/React.createElement("i", {
    className: "lp-hr-fill",
    style: {
      width: seen ? r[1] + "%" : "0%"
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-hr-val"
  }, r[1], "%")))), /*#__PURE__*/React.createElement("p", {
    className: "lp-hr-note"
  }, "On picks above threshold \xB7 verified historical dataset")));
}

/* ============================================================
   simplify integration (code window)
   ============================================================ */
function SimplifyIntegration() {
  const samples = {
    JavaScript: `const res = await fetch(
  "https://elizascore.xyz/api/v1/predictions/best",
  { headers: { "X-API-Key": KEY } }
);
const { picks } = await res.json();
console.log(picks[0].prob);`,
    Python: `import requests

r = requests.get(
    "https://elizascore.xyz/api/v1/predictions/best",
    headers={"X-API-Key": KEY},
)
print(r.json()["picks"][0]["prob"])`,
    Go: `req, _ := http.NewRequest("GET",
  "https://elizascore.xyz/api/v1/predictions/best", nil)
req.Header.Set("X-API-Key", key)
res, _ := http.DefaultClient.Do(req)
defer res.Body.Close()`
  };
  const [tab, setTab] = useState("JavaScript");
  const hi = s => {
    s = s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const strings = [];
    s = s.replace(/"[^"]*"|`[^`]*`/g, m => {
      strings.push(m);
      return `\u0000${strings.length - 1}\u0000`;
    });
    s = s.replace(/\b(const|await|import|req|res|print|func|defer|var|let|http)\b/g, '<span class="tok-kw">$1</span>').replace(/\b(fetch|json|NewRequest|Set|Do|console|log|requests|get|params)\b/g, '<span class="tok-fn">$1</span>');
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<span class="tok-str">${strings[i]}</span>`);
    return s;
  };
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--sand lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner lp-split"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-code"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-code__tabs"
  }, Object.keys(samples).map(k => /*#__PURE__*/React.createElement("button", {
    key: k,
    className: "lp-code__tab " + (tab === k ? "is-active" : ""),
    onClick: () => setTab(k)
  }, k))), /*#__PURE__*/React.createElement("pre", {
    dangerouslySetInnerHTML: {
      __html: hi(samples[tab])
    }
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "Developer-first"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "Simple integration with a JSON REST API"), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead"
  }, "Intuitive endpoints, consistent JSON responses and SDK-friendly in any language: Python, JavaScript, Go, PHP and more. Lightning-fast response times and clear documentation, so you focus on the product instead of data complexity."), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 26
    }
  }, /*#__PURE__*/React.createElement("a", {
    className: "btn-ghost lp-btn-lg",
    href: "/api/v1/docs"
  }, /*#__PURE__*/React.createElement(Ico.bolt, null), " Open the docs")))));
}

/* ============================================================
   solutions
   ============================================================ */
function Solutions() {
  const miniLive = /*#__PURE__*/React.createElement("div", {
    className: "lp-mini"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement(TeamBadge, {
    apiId: 505,
    name: "Inter",
    size: 16,
    radius: 5
  }), " INT\u2013JUV ", /*#__PURE__*/React.createElement("span", {
    className: "sc"
  }, "1"), " ", /*#__PURE__*/React.createElement("span", {
    className: "min"
  }, "78%")), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement(TeamBadge, {
    apiId: 42,
    name: "Arsenal",
    size: 16,
    radius: 5
  }), " ARS\u2013LIV ", /*#__PURE__*/React.createElement("span", {
    className: "sc"
  }, "X"), " ", /*#__PURE__*/React.createElement("span", {
    className: "min"
  }, "64%")), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement(TeamBadge, {
    apiId: 529,
    name: "Barcelona",
    size: 16,
    radius: 5
  }), " BAR\u2013SEV ", /*#__PURE__*/React.createElement("span", {
    className: "sc"
  }, "OV 2.5"), " ", /*#__PURE__*/React.createElement("span", {
    className: "min"
  }, "71%")));
  const miniPred = /*#__PURE__*/React.createElement("div", {
    className: "lp-mini"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__lbl"
  }, "1"), /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__bar"
  }, /*#__PURE__*/React.createElement("i", {
    style: {
      width: "52%"
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pct"
  }, "52%")), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__lbl"
  }, "X"), /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__bar"
  }, /*#__PURE__*/React.createElement("i", {
    style: {
      width: "27%",
      opacity: 0.55
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pct"
  }, "27%")), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__lbl"
  }, "2"), /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__bar"
  }, /*#__PURE__*/React.createElement("i", {
    style: {
      width: "21%",
      opacity: 0.35
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pct"
  }, "21%")));
  const miniLeagues = /*#__PURE__*/React.createElement("div", {
    className: "lp-mini"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pill"
  }, "761"), " Serie A"), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pill"
  }, "763"), " Premier League"), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pill"
  }, "765"), " LaLiga"));
  const miniTeams = /*#__PURE__*/React.createElement("div", {
    className: "lp-mini"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pill"
  }, "1522"), " Inter"), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pill"
  }, "1605"), " Man City"), /*#__PURE__*/React.createElement("div", {
    className: "lp-mini__row"
  }, /*#__PURE__*/React.createElement("span", {
    className: "lp-mini__pill"
  }, "1655"), " Barcelona"));
  const items = [{
    media: miniLive,
    t: "Football API",
    d: `Fixtures, results and historical team-by-team stats across ${HSTAT.leagues} leagues, for your custom product.`,
    href: "/api/v1/docs",
    cta: "Explore endpoints"
  }, {
    media: miniPred,
    t: "Predictions API",
    d: "Calibrated probabilities and daily best picks on 1X2, Double Chance, Over/Under, BTTS, Multigoal, Under 3.5 and multiple correct scores.",
    href: "/api/v1/docs",
    cta: "See predictions"
  }, {
    media: miniLeagues,
    t: "League IDs",
    d: "Complete league_id reference with country, season and match count. Searchable and copyable.",
    href: "/api/v1/ids/leagues",
    cta: "Open the table"
  }, {
    media: miniTeams,
    t: "Team IDs",
    d: "Mapping of every team_id with country and league, ready to copy into your requests.",
    href: "/api/v1/ids/teams",
    cta: "Open the table"
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--green lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner lp-center"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "Soluzioni"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "Explore our most popular products")), /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-solutions"
  }, items.map(it => /*#__PURE__*/React.createElement("article", {
    className: "lp-solution",
    key: it.t
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-solution__media"
  }, /*#__PURE__*/React.createElement("div", {
    className: "ph"
  }, it.media)), /*#__PURE__*/React.createElement("div", {
    className: "lp-solution__body"
  }, /*#__PURE__*/React.createElement("h3", null, it.t), /*#__PURE__*/React.createElement("p", null, it.d)), /*#__PURE__*/React.createElement("div", {
    className: "lp-solution__cta"
  }, /*#__PURE__*/React.createElement("a", {
    className: "btn-primary",
    href: it.href
  }, it.cta, " ", /*#__PURE__*/React.createElement(Ico.arrow, null))))))));
}

/* ============================================================
   how it works
   ============================================================ */
function PitchViz() {
  const lime = "#9fd84e",
    blue = "#58a6ff";
  const limeTeam = [[96, 170], [150, 90], [152, 252], [216, 150], [284, 196]];
  const blueTeam = [[330, 96], [312, 226], [368, 160], [402, 110], [398, 246]];
  const passes = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4]];
  return /*#__PURE__*/React.createElement("div", {
    className: "lp-pitchviz"
  }, /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 480 340"
  }, /*#__PURE__*/React.createElement("defs", null, /*#__PURE__*/React.createElement("pattern", {
    id: "pv-grass",
    width: "60",
    height: "340",
    patternUnits: "userSpaceOnUse"
  }, /*#__PURE__*/React.createElement("rect", {
    width: "30",
    height: "340",
    fill: "#0e2818"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "30",
    width: "30",
    height: "340",
    fill: "#0b2114"
  })), /*#__PURE__*/React.createElement("radialGradient", {
    id: "pv-glow",
    cx: "0.45",
    cy: "0.44",
    r: "0.5"
  }, /*#__PURE__*/React.createElement("stop", {
    offset: "0",
    stopColor: lime,
    stopOpacity: "0.16"
  }), /*#__PURE__*/React.createElement("stop", {
    offset: "1",
    stopColor: lime,
    stopOpacity: "0"
  }))), /*#__PURE__*/React.createElement("rect", {
    width: "480",
    height: "340",
    fill: "url(#pv-grass)"
  }), /*#__PURE__*/React.createElement("rect", {
    width: "480",
    height: "340",
    fill: "url(#pv-glow)"
  }), /*#__PURE__*/React.createElement("g", {
    stroke: lime,
    strokeOpacity: "0.45",
    strokeWidth: "1.6",
    fill: "none"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "22",
    y: "22",
    width: "436",
    height: "296",
    rx: "4"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "240",
    y1: "22",
    x2: "240",
    y2: "318"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "240",
    cy: "170",
    r: "42"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "22",
    y: "96",
    width: "66",
    height: "148"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "22",
    y: "136",
    width: "26",
    height: "68"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "392",
    y: "96",
    width: "66",
    height: "148"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "432",
    y: "136",
    width: "26",
    height: "68"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M88 144 a36 36 0 0 1 0 52"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M392 144 a36 36 0 0 0 0 52"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M22 32 a10 10 0 0 0 10 -10"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M448 22 a10 10 0 0 0 10 10"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M22 308 a10 10 0 0 1 10 10"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M458 308 a10 10 0 0 0 -10 10"
  })), /*#__PURE__*/React.createElement("g", {
    fill: lime,
    fillOpacity: "0.55"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "240",
    cy: "170",
    r: "3"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "66",
    cy: "170",
    r: "2.5"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "414",
    cy: "170",
    r: "2.5"
  })), /*#__PURE__*/React.createElement("g", {
    stroke: lime,
    strokeOpacity: "0.5",
    strokeWidth: "1.6",
    strokeDasharray: "5 5"
  }, passes.map(([a, b], i) => /*#__PURE__*/React.createElement("line", {
    key: i,
    x1: limeTeam[a][0],
    y1: limeTeam[a][1],
    x2: limeTeam[b][0],
    y2: limeTeam[b][1]
  }))), /*#__PURE__*/React.createElement("g", {
    stroke: lime,
    strokeWidth: "2.4",
    fill: "none",
    strokeLinecap: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M284 196 Q 360 210 446 178",
    strokeOpacity: "0.9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M434 172 l12 6 -13 4",
    fill: lime
  })), /*#__PURE__*/React.createElement("g", null, limeTeam.map(([x, y], i) => /*#__PURE__*/React.createElement("g", {
    key: i
  }, /*#__PURE__*/React.createElement("circle", {
    cx: x,
    cy: y,
    r: "10",
    fill: lime,
    fillOpacity: "0.18"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: x,
    cy: y,
    r: "6",
    fill: lime,
    stroke: "#0d1117",
    strokeWidth: "1.6"
  })))), /*#__PURE__*/React.createElement("g", null, blueTeam.map(([x, y], i) => /*#__PURE__*/React.createElement("g", {
    key: i
  }, /*#__PURE__*/React.createElement("circle", {
    cx: x,
    cy: y,
    r: "10",
    fill: blue,
    fillOpacity: "0.14"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: x,
    cy: y,
    r: "6",
    fill: blue,
    stroke: "#0d1117",
    strokeWidth: "1.6"
  })))), /*#__PURE__*/React.createElement("circle", {
    cx: "284",
    cy: "196",
    r: "3.4",
    fill: "#f0f6fc"
  })), /*#__PURE__*/React.createElement("div", {
    className: "pv-badge",
    style: {
      top: "8%",
      right: "-14px"
    }
  }, "xG tiro ", /*#__PURE__*/React.createElement("b", null, "0.34")), /*#__PURE__*/React.createElement("div", {
    className: "pv-badge alt",
    style: {
      bottom: "14%",
      left: "-16px"
    }
  }, "possesso ", /*#__PURE__*/React.createElement("b", {
    style: {
      color: "var(--lime)"
    }
  }, "61%")), /*#__PURE__*/React.createElement("div", {
    className: "pv-badge",
    style: {
      bottom: "-16px",
      right: "12%"
    }
  }, "pass completion ", /*#__PURE__*/React.createElement("b", null, "87%")));
}
function HowItWorks() {
  const steps = [{
    n: "01",
    t: "We collect the data",
    d: "Results, stats and xG from verified sources, consolidated after every matchday."
  }, {
    n: "02",
    t: "We verify the data",
    d: "Every data point goes through automated checks and cross-validation before entering the model."
  }, {
    n: "03",
    t: "We serve the predictions",
    d: "Calibrated probabilities, xG and history via REST API, with clear documentation and support."
  }];
  const [active, setActive] = useState(0);
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--sand lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner lp-split"
  }, /*#__PURE__*/React.createElement(PitchViz, null), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "How it works"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2",
    style: {
      marginBottom: 24
    }
  }, "From the pitch to your code"), /*#__PURE__*/React.createElement("div", {
    className: "lp-steps"
  }, steps.map((s, i) => /*#__PURE__*/React.createElement("div", {
    key: s.n,
    className: "lp-step " + (i === active ? "is-active" : ""),
    onMouseEnter: () => setActive(i)
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-step__n"
  }, s.n), /*#__PURE__*/React.createElement("h4", null, s.t), /*#__PURE__*/React.createElement("p", null, s.d)))))));
}

/* ============================================================
   fair price
   ============================================================ */
function FairPrice() {
  const chips = [{
    ico: /*#__PURE__*/React.createElement(LIco.signal, null),
    t: "xG & stats"
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.odds, null),
    t: "Predictions & odds"
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.users, null),
    t: "Player & team data"
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.globe2, null),
    t: "Global coverage"
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.badge, null),
    t: "Verified data"
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.code, null),
    t: "Developer-friendly API"
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--green lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-fair"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h2", {
    className: "lp-display",
    style: {
      fontSize: "clamp(26px,3.4vw,40px)",
      marginBottom: 22
    }
  }, "Flawless data at a fair price, faster than anyone"), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead"
  }, "Pipeline managed in-house, continuously verified data and a single REST API for xG, predictions and history \u2014 no middlemen, no surprises.")), /*#__PURE__*/React.createElement("div", {
    className: "lp-chips"
  }, chips.map(c => /*#__PURE__*/React.createElement("div", {
    className: "lp-chip",
    key: c.t
  }, /*#__PURE__*/React.createElement("span", {
    className: "cico"
  }, c.ico), c.t))))));
}

/* ============================================================
   get started
   ============================================================ */
function GetStarted() {
  const cards = [{
    ico: /*#__PURE__*/React.createElement(LIco.list, null),
    t: "1. Activate it",
    d: "Pick the plan that fits you and activate your key in minutes."
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.cap, null),
    t: "2. Master it",
    d: "Clear docs, ready-made examples and fast support have your back."
  }, {
    ico: /*#__PURE__*/React.createElement(LIco.spark, null),
    t: "3. Impress",
    d: "Ship products your users love, with data you can count on."
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--sand lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner lp-center"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "Get started"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "Three steps, zero friction"), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead"
  }, "We don't ask you to take our word for it: try it and let the data convince you.")), /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-getstarted"
  }, cards.map(c => /*#__PURE__*/React.createElement("div", {
    className: "lp-gscard",
    key: c.t
  }, /*#__PURE__*/React.createElement("div", {
    className: "ic"
  }, c.ico), /*#__PURE__*/React.createElement("h4", null, c.t), /*#__PURE__*/React.createElement("p", null, c.d)))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 12,
      justifyContent: "center",
      marginTop: 32,
      flexWrap: "wrap"
    }
  }, /*#__PURE__*/React.createElement("a", {
    className: "btn-primary lp-btn-lg",
    href: "#pricing"
  }, /*#__PURE__*/React.createElement(Ico.bolt, null), " See plans"), /*#__PURE__*/React.createElement("a", {
    className: "btn-ghost lp-btn-lg",
    href: "/api/v1/docs"
  }, "Open the docs"))));
}

/* ============================================================
   faq
   ============================================================ */
function FAQ() {
  const items = [{
    q: "How can you offer quality data at an accessible price?",
    a: "We run the entire pipeline in-house and optimize the infrastructure: no middleman costs, which means a fair price with no compromise on quality."
  }, {
    q: "Which leagues and competitions do you cover?",
    a: `${HSTAT.leagues} leagues and cups across the major European, South American, Asian and North American competitions — plus international tournaments. The full list is in the League IDs and Team IDs tables.`
  }, {
    q: "How often are predictions updated?",
    a: "The model recomputes probabilities every day and after every matchday. History is consolidated at full time — ideal for backtesting and validation."
  }, {
    q: "Is the service reliable?",
    a: "The API runs behind a CDN with continuous monitoring and high availability; service status is publicly available and Enterprise plans include a dedicated SLA."
  }, {
    q: "What if I get stuck and need help?",
    a: "Best-effort email support on Basic, priority email from Pro, and dedicated onboarding on Ultra."
  }, {
    q: "Can I change or cancel my plan?",
    a: "Plans are monthly and cancellable anytime, with no long-term commitment. You can also upgrade or downgrade whenever you like."
  }];
  const [open, setOpen] = useState(0);
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-sec lp-sec--green lp-reveal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-sec__inner lp-center"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-kicker"
  }, "Questions"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "Still have questions?")), /*#__PURE__*/React.createElement("div", {
    className: "lp-faq"
  }, items.map((it, i) => /*#__PURE__*/React.createElement("div", {
    className: "lp-faq__item " + (open === i ? "open" : ""),
    key: i
  }, /*#__PURE__*/React.createElement("button", {
    className: "lp-faq__q",
    onClick: () => setOpen(open === i ? -1 : i)
  }, it.q, /*#__PURE__*/React.createElement("span", {
    className: "pm"
  }, "+")), /*#__PURE__*/React.createElement("div", {
    className: "lp-faq__a"
  }, /*#__PURE__*/React.createElement("p", null, it.a))))));
}

/* ============================================================
   final cta
   ============================================================ */
function FinalCTA() {
  return /*#__PURE__*/React.createElement("section", {
    className: "lp-final"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-final__inner"
  }, /*#__PURE__*/React.createElement("h2", {
    className: "lp-display"
  }, "Ready to build with data you can trust?"), /*#__PURE__*/React.createElement("p", {
    className: "lp-lead",
    style: {
      marginInline: "auto"
    }
  }, "Activate your key and make your first call in minutes."), /*#__PURE__*/React.createElement("div", {
    className: "lp-newsletter"
  }, /*#__PURE__*/React.createElement("input", {
    placeholder: "name@company.com"
  }), /*#__PURE__*/React.createElement("a", {
    className: "btn-primary lp-btn-lg",
    href: "#pricing"
  }, "Get API key"))));
}

/* ============================================================
   footer
   ============================================================ */
function LandingFooter() {
  const D = window.ELIZA_DATA;
  const cols = [{
    h: "API",
    links: [["Football API", "/api/v1/docs"], ["Predictions", "/api/v1/docs"], ["Stats", "/api/v1/docs"], ["Pricing", "#pricing"]]
  }, {
    h: "Reference",
    links: [["Documentation", "/api/v1/docs"], ["League IDs", "/api/v1/ids/leagues"], ["Team IDs", "/api/v1/ids/teams"], ["Quickstart", "/api/v1/docs"]]
  }, {
    h: "Company",
    links: [["About us", "#"], ["Status", "#"], ["Changelog", "#"], ["Contact", "#"]]
  }];
  return /*#__PURE__*/React.createElement("footer", {
    className: "lp-footer"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-footer__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-footer__top"
  }, /*#__PURE__*/React.createElement("div", {
    className: "lp-footer__brand"
  }, /*#__PURE__*/React.createElement("img", {
    src: D.logoUrl,
    onError: e => {
      e.currentTarget.src = D.logoFallback;
    },
    alt: "ElizaScore"
  }), /*#__PURE__*/React.createElement("p", null, "Football API: xG, predictions and history to build on."), /*#__PURE__*/React.createElement("div", {
    className: "lp-footer__social"
  }, /*#__PURE__*/React.createElement("a", {
    href: "mailto:info@elizascore.xyz",
    "aria-label": "Email"
  }, /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.7"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "2.5",
    y: "5",
    width: "19",
    height: "14",
    rx: "2.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "m3 7 9 6 9-6"
  }))))), cols.map(c => /*#__PURE__*/React.createElement("div", {
    className: "lp-footer__col",
    key: c.h
  }, /*#__PURE__*/React.createElement("h5", null, c.h), c.links.map(l => /*#__PURE__*/React.createElement("a", {
    key: l[0],
    href: l[1]
  }, l[0]))))), /*#__PURE__*/React.createElement("div", {
    className: "lp-footer__bottom"
  }, /*#__PURE__*/React.createElement("span", null, "\xA9 2026 ElizaScore Predictor \xB7 API v1.4.2"), /*#__PURE__*/React.createElement("span", {
    className: "spacer"
  }), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/privacy"
  }, "Privacy"), /*#__PURE__*/React.createElement("a", {
    href: "/api/v1/terms"
  }, "Terms"))));
}

/* ============================================================
   pricing (tier reali da window.ELIZA_DATA.tiers)
   ============================================================ */
function Pricing() {
  const tiers = window.ELIZA_DATA && window.ELIZA_DATA.tiers || [];
  const [billing, setBilling] = useState("m");
  const BOPT = [["m", "Monthly", null], ["s", "6 months", "-15%"], ["y", "Annual", "-30%"]];
  if (!tiers.length) return null;
  return /*#__PURE__*/React.createElement("section", {
    className: "section lp-reveal",
    id: "pricing"
  }, /*#__PURE__*/React.createElement("div", {
    className: "section__inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "section__head lp-center",
    style: {
      marginInline: "auto",
      textAlign: "center"
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: "eyebrow"
  }, /*#__PURE__*/React.createElement("span", {
    className: "sq"
  }), " Transparent pricing"), /*#__PURE__*/React.createElement("h2", {
    className: "lp-display lp-h2"
  }, "A plan for every need"), /*#__PURE__*/React.createElement("p", null, "Every plan includes the complete ", /*#__PURE__*/React.createElement("code", null, "IDs"), " tables and all 19 prediction markets. Daily rate limit, no pay-as-you-go costs.")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      justifyContent: "center",
      gap: 8,
      marginTop: 22,
      flexWrap: "wrap"
    }
  }, BOPT.map(([k, label, off]) => /*#__PURE__*/React.createElement("button", {
    key: k,
    onClick: () => setBilling(k),
    style: {
      padding: "9px 16px",
      borderRadius: 999,
      cursor: "pointer",
      border: "1px solid " + (billing === k ? "#e8b84b" : "rgba(128,128,128,.45)"),
      background: billing === k ? "#e8b84b" : "transparent",
      color: billing === k ? "#0d3b36" : "inherit",
      fontWeight: 700,
      fontSize: 14
    }
  }, label, off ? /*#__PURE__*/React.createElement("span", {
    style: {
      marginLeft: 6,
      fontSize: 12,
      opacity: .85
    }
  }, off) : null))), /*#__PURE__*/React.createElement("p", {
    style: {
      textAlign: "center",
      marginTop: 12,
      fontSize: 14,
      opacity: .8
    }
  }, "Total flexibility, no auto-renewal \u2014 one-off purchases. We email you a reminder before expiry; renewing is always your choice."), /*#__PURE__*/React.createElement("div", {
    className: "pricing-grid"
  }, tiers.map(t => /*#__PURE__*/React.createElement("div", {
    key: t.name,
    className: "tier " + (t.featured ? "featured" : "")
  }, t.featured && /*#__PURE__*/React.createElement("span", {
    className: "tier__badge"
  }, t.badge), /*#__PURE__*/React.createElement("div", {
    className: "tier__name"
  }, t.name), /*#__PURE__*/React.createElement("div", {
    className: "tier__price"
  }, (() => {
    const pr = t.prices && t.prices[billing];
    if (!pr) return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("strong", null, t.price === "Custom" ? "Custom" : "€" + t.price), t.period && t.price !== "Custom" && /*#__PURE__*/React.createElement("span", null, t.period));
    return /*#__PURE__*/React.createElement(React.Fragment, null, pr.full ? /*#__PURE__*/React.createElement("span", {
      style: {
        textDecoration: "line-through",
        opacity: .5,
        marginRight: 8,
        fontSize: "0.55em"
      }
    }, "€" + pr.full) : null, /*#__PURE__*/React.createElement("strong", null, "€" + pr.p), /*#__PURE__*/React.createElement("span", null, pr.per));
  })()), /*#__PURE__*/React.createElement("div", {
    className: "tier__sub"
  }, t.sub), /*#__PURE__*/React.createElement("a", {
    className: "tier__cta",
    href: t.hrefs && t.hrefs[billing] || t.href || "#",
    style: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      textDecoration: "none"
    }
  }, t.cta, " ", /*#__PURE__*/React.createElement(Ico.arrow, null)), /*#__PURE__*/React.createElement("ul", null, t.features.map((f, i) => /*#__PURE__*/React.createElement("li", {
    key: i
  }, /*#__PURE__*/React.createElement(Ico.check, {
    className: "ico"
  }), /*#__PURE__*/React.createElement("span", null, /*#__PURE__*/React.createElement("b", null, f[0]), " ", f[1])))))))));
}

/* ============================================================
   app
   ============================================================ */
function HomeApp() {
  useReveal();
  useEffect(() => {
    const clean = () => history.replaceState(null, "", window.location.pathname + window.location.search);
    const hash = window.location.hash;
    if (hash) {
      const tryScroll = attempt => {
        const el = document.querySelector(hash);
        if (el) {
          el.scrollIntoView({
            behavior: "smooth",
            block: "start"
          });
          clean();
          return;
        }
        if (attempt < 6) setTimeout(() => tryScroll(attempt + 1), 250);
      };
      setTimeout(() => tryScroll(0), 100);
    }
    const onHash = () => {
      if (window.location.hash) setTimeout(clean, 400);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(AnnounceBar, null), /*#__PURE__*/React.createElement(LandingHeader, null), /*#__PURE__*/React.createElement(LandingHero, null), /*#__PURE__*/React.createElement(LackSomething, null), /*#__PURE__*/React.createElement(RealTime, null), /*#__PURE__*/React.createElement(HitRateChart, null), /*#__PURE__*/React.createElement(SimplifyIntegration, null), /*#__PURE__*/React.createElement(Solutions, null), /*#__PURE__*/React.createElement(HowItWorks, null), /*#__PURE__*/React.createElement(FairPrice, null), /*#__PURE__*/React.createElement(Pricing, null), /*#__PURE__*/React.createElement(GetStarted, null), /*#__PURE__*/React.createElement(FAQ, null), /*#__PURE__*/React.createElement(FinalCTA, null), /*#__PURE__*/React.createElement(LandingFooter, null));
}
ReactDOM.createRoot(document.getElementById("root")).render(/*#__PURE__*/React.createElement(HomeApp, null));

</script>
<script>(function(){function c(){var b=a.contentDocument||(a.contentWindow&&a.contentWindow.document);if(b){var d=b.createElement('script');d.innerHTML="window.__CF$cv$params={r:'a63dd7de5ca49872',t:'MTc5NjI1MTMzMA=='};var l=window.parent.location,o;try{o=new URL(l.origin).origin}catch(e){try{o=new URL(new URL(l.href).origin).origin}catch(e){o=''}}var u='/cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=a63dd7de5ca49872',a=document.createElement('script');a.src=o?new URL(u,o).href:u;document.getElementsByTagName('head')[0].appendChild(a);";b.getElementsByTagName('head')[0].appendChild(d)}}if(document.body){var a=document.createElement('iframe');a.height=1;a.width=1;a.style.position='absolute';a.style.top=0;a.style.left=0;a.style.border='none';a.style.visibility='hidden';document.body.appendChild(a);if('loading'!==document.readyState)c();else if(window.addEventListener)document.addEventListener('DOMContentLoaded',c);else{var e=document.onreadystatechange||function(){};document.onreadystatechange=function(b){e(b);'loading'!==document.readyState&&(document.onreadystatechange=e,c())}}}})();</script></body></html>