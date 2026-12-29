export default function Art() {
  return (
    <svg className="art" viewBox="0 0 550 340" aria-hidden>
      <defs>
        <radialGradient id="shine" cx=".32" cy=".18" r=".85">
          <stop stopColor="#fff" stopOpacity=".75" />
          <stop offset=".33" stopColor="#fff" stopOpacity=".03" />
          <stop offset=".65" stopOpacity="0" />
          <stop offset=".94" stopColor="#210646" stopOpacity=".45" />
          <stop offset="1" stopColor="#ffaaff" stopOpacity=".3" />
        </radialGradient>
        <linearGradient id="label" x2=".25" y2="1">
          <stop stopColor="white" />
          <stop offset=".6" stopColor="#fffafa" />
          <stop offset="1" stopColor="#d2c6f0" />
        </linearGradient>
        <linearGradient id="gold" x2="1" y2=".3">
          <stop stopColor="#fc8311" />
          <stop offset=".45" stopColor="#ffef88" />
          <stop offset=".7" stopColor="#ff9b12" />
          <stop offset="1" stopColor="#fff397" />
        </linearGradient>
      </defs>
      {[0, 1, 2].map((i) => (
        <ellipse
          key={i}
          cx="295"
          cy="180"
          rx={318 + i * 24}
          ry={105 + i * 15}
          fill="none"
          stroke="#e8bcff"
          strokeOpacity=".23"
          transform="rotate(-24 295 180)"
        />
      ))}
      {Array.from({ length: 34 }, (_, i) => (
        <rect
          key={i}
          x="0"
          y="0"
          width={4 + (i % 4)}
          height={7 + (i % 11)}
          rx="1"
          fill={["url(#gold)", "#ff86dc", "#bd94ff", "#ffcf44"][i % 4]}
          transform={
            "translate(" +
            (24 + ((i * 139) % 510)) +
            " " +
            (10 + ((i * i * 37) % 317)) +
            ") rotate(" +
            i * 77 +
            ")"
          }
        />
      ))}
      <g fill="none" stroke="url(#gold)" strokeWidth="9">
        <path d="M66 140q55-40 25-54t17-37" />
        <path d="M423 138q-2-46 24-36t20-48" />
        <path d="M304 296q24 28 37-2t32 2" />
      </g>
      {(
        [
          ["12", 175, 238, 72, 17, "#fd4f9e"],
          ["07", 302, 145, 111, -15, "#ffb51f"],
          ["23", 424, 235, 64, 19, "#9250ff"],
        ] as const
      ).map(([num, x, y, r, a, color]) => (
        <g
          key={num}
          transform={
            "translate(" +
            x +
            " " +
            y +
            ") rotate(" +
            a +
            ") scale(" +
            r / 100 +
            ")"
          }
          style={{ filter: "drop-shadow(5px 15px 10px #25095266)" }}
        >
          <circle r="100" fill={color} />
          <circle r="100" fill="url(#shine)" />
          <circle cy="-4" cx="-4" r="64" fill="#24042a33" />
          <circle cy="-6" cx="-5" r="62" fill="url(#label)" />
          <text
            textAnchor="middle"
            x="-6"
            y="20"
            fontFamily="Arial,sans-serif"
            fontWeight="1000"
            fontSize="76"
            letterSpacing="-5"
            fill="#291247"
          >
            {num}
          </text>
          <path
            d="M-80 -38Q-60 -84 -16 -89Q-60 -76 -80 -38"
            fill="white"
            opacity=".85"
          />
        </g>
      ))}
    </svg>
  );
}
