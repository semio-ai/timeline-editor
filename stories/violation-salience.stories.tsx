import type { Meta, StoryObj } from "@storybook/react-vite";
import { Theme } from "@semio/ui";
import {
  BAND_FILL_OPACITY,
  BAND_STRIPE_OPACITY,
  LayerBand,
  TRACK_BACKGROUND,
  ViolationSalience,
  getBackgroundElementProps,
  getThemeAwareOpacity,
  oklabLightness,
  salientColor,
  salientOpacity,
} from "@semio/timeline-editor";

/**
 * Violation bands for twelve track hues in all three saliences and both
 * themes, for design to judge the values across the palette before they ship.
 *
 * Each band is drawn with CSS from exactly the values the timeline's band
 * shader is given — the salience functions, then the theme's own adjustments
 * (`getBackgroundElementProps`: the dark theme's highlight mix and the light
 * theme's lower opacity) — as diagonal stripes 8 px wide every 16 px over the
 * fill, on the track area's background. Each cell shows the selected layer
 * above the background layer, the two ends of the opacity range. A High
 * band's 1 px edge runs along its top and bottom. The number under a High
 * band is its OKLab lightness gap from the background, which stays at or
 * above 0.25.
 */
const meta: Meta = {
  title: "violations/Salience",
  parameters: { layout: "fullscreen" },
};
export default meta;

type Story = StoryObj;

/** Twelve hues around the wheel, as tracks take them, and a grey. */
const HUES = [
  ...Array.from({ length: 12 }, (_, i) => `hsl(${(i * 30).toString()} 70% 50%)`),
  "#808080",
];

const SALIENCES = [ViolationSalience.High, ViolationSalience.Medium, ViolationSalience.Low];
const THEMES = [Theme.Dark, Theme.Light] as const;
const LAYERS = [LayerBand.ForegroundSelected, LayerBand.Background];

function Band({
  hue,
  salience,
  theme,
  layer,
}: {
  hue: string;
  salience: ViolationSalience;
  theme: Theme.Dark | Theme.Light;
  layer: LayerBand;
}) {
  const base = salientColor(hue, salience, theme);
  const stripe = getBackgroundElementProps(
    base,
    salientOpacity(BAND_STRIPE_OPACITY[layer], salience),
    theme,
    theme === Theme.Dark,
  );
  const fill = getThemeAwareOpacity(salientOpacity(BAND_FILL_OPACITY[layer], salience), theme);
  const tint = (opacity: number) =>
    `color-mix(in oklab, ${stripe.color} ${(opacity * 100).toFixed(1)}%, transparent)`;
  const edge = salience === ViolationSalience.High ? `1px solid ${tint(stripe.opacity)}` : "none";
  return (
    <div
      style={{
        height: 18,
        backgroundColor: tint(fill),
        backgroundImage: `repeating-linear-gradient(45deg, ${tint(stripe.opacity)} 0 8px, transparent 8px 16px)`,
        borderTop: edge,
        borderBottom: edge,
      }}
    />
  );
}

function Panel({ theme }: { theme: Theme.Dark | Theme.Light }) {
  const background = TRACK_BACKGROUND[theme];
  const text = theme === Theme.Dark ? "#d4d4d4" : "#404040";
  return (
    <div style={{ background, color: text, padding: 16, flex: 1, fontSize: 11 }}>
      <div style={{ marginBottom: 8, fontWeight: 600 }}>
        {theme === Theme.Dark ? "Dark" : "Light"} theme
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "88px repeat(3, 1fr)", gap: 8 }}>
        <div />
        {SALIENCES.map((salience) => (
          <div key={salience} style={{ textTransform: "capitalize" }}>
            {salience}
          </div>
        ))}
        {HUES.map((hue) => (
          <div key={hue} style={{ display: "contents" }}>
            <div style={{ alignSelf: "center" }}>{hue}</div>
            {SALIENCES.map((salience) => (
              <div key={salience} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {LAYERS.map((layer) => (
                  <Band key={layer} hue={hue} salience={salience} theme={theme} layer={layer} />
                ))}
                {salience === ViolationSalience.High && (
                  <div style={{ opacity: 0.7 }}>
                    ΔL{" "}
                    {Math.abs(
                      oklabLightness(salientColor(hue, salience, theme)) -
                        oklabLightness(background),
                    ).toFixed(2)}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Twelve hues × three saliences × two themes. */
export const AllSaliences: Story = {
  render: () => (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      {THEMES.map((theme) => (
        <Panel key={theme} theme={theme} />
      ))}
    </div>
  ),
};
