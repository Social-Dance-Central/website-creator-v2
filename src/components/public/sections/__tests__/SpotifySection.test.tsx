import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SpotifySection, { parseSpotify } from "../SpotifySection";

const PLAYLIST = "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M";

describe("parseSpotify", () => {
  it("parses a plain share URL", () => {
    expect(parseSpotify(PLAYLIST)).toEqual({
      type: "playlist",
      id: "37i9dQZF1DXcBWIGoYBM5M",
    });
  });

  it("ignores the ?si= tracking query", () => {
    expect(parseSpotify(`${PLAYLIST}?si=abc123&utm_source=copy`)).toEqual({
      type: "playlist",
      id: "37i9dQZF1DXcBWIGoYBM5M",
    });
  });

  it("tolerates the /intl-xx locale segment", () => {
    expect(parseSpotify("https://open.spotify.com/intl-es/album/4aawyAB9vmqN3uQ7FjRGTy")).toEqual({
      type: "album",
      id: "4aawyAB9vmqN3uQ7FjRGTy",
    });
  });

  it("accepts an already-embed URL", () => {
    expect(parseSpotify("https://open.spotify.com/embed/track/11dFghVXANMlKmJXsNCbNl")).toEqual({
      type: "track",
      id: "11dFghVXANMlKmJXsNCbNl",
    });
  });

  it("accepts a spotify: URI", () => {
    expect(parseSpotify("spotify:artist:0OdUWJ0sBjDrqHygGUXeCF")).toEqual({
      type: "artist",
      id: "0OdUWJ0sBjDrqHygGUXeCF",
    });
  });

  it("extracts the src from a pasted <iframe> embed", () => {
    const iframe = `<iframe src="https://open.spotify.com/embed/show/4rOoJ6Egrf8K2IrywzwOMk?utm_source=generator" width="100%" height="352"></iframe>`;
    expect(parseSpotify(iframe)).toEqual({ type: "show", id: "4rOoJ6Egrf8K2IrywzwOMk" });
  });

  it("returns null for a non-Spotify URL", () => {
    expect(parseSpotify("https://example.com/playlist/123")).toBeNull();
  });

  it("returns null for empty input", () => {
    expect(parseSpotify("   ")).toBeNull();
  });
});

describe("SpotifySection", () => {
  it("renders the prehosted embed iframe for a playlist URL", () => {
    render(<SpotifySection url={PLAYLIST} />);
    const iframe = screen.getByTitle("Spotify player");
    expect(iframe).toHaveAttribute(
      "src",
      "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M",
    );
    expect(iframe).toHaveAttribute("loading", "lazy");
  });

  it("defaults to Spotify's lighter default (no theme param)", () => {
    render(<SpotifySection url={PLAYLIST} />);
    expect(screen.getByTitle("Spotify player")).toHaveAttribute(
      "src",
      "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M",
    );
  });

  it("appends theme=0 only for the darker Dark theme", () => {
    render(<SpotifySection url={PLAYLIST} theme="dark" />);
    expect(screen.getByTitle("Spotify player")).toHaveAttribute(
      "src",
      "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M?theme=0",
    );
  });

  it("uses no theme param for the lighter Light theme", () => {
    render(<SpotifySection url={PLAYLIST} theme="light" />);
    expect(screen.getByTitle("Spotify player")).toHaveAttribute(
      "src",
      "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M",
    );
  });

  it("applies the height preset", () => {
    render(<SpotifySection url={PLAYLIST} size="compact" />);
    expect(screen.getByTitle("Spotify player")).toHaveAttribute("height", "152");
  });

  it("shows a hint when no link is configured", () => {
    render(<SpotifySection url="" />);
    expect(screen.getByText("No Spotify link added yet")).toBeInTheDocument();
  });

  it("shows a hint for an unrecognized link", () => {
    render(<SpotifySection url="https://example.com/not-spotify" />);
    expect(screen.getByText("Invalid Spotify link")).toBeInTheDocument();
  });
});
