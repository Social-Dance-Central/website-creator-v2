import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import VideoSection from "../VideoSection";

describe("VideoSection: empty / no URL", () => {
  it("renders a placeholder when videoUrl is absent", () => {
    const { getByText } = render(<VideoSection />);
    expect(getByText(/No video added yet/i)).toBeTruthy();
  });

  it("renders a placeholder when videoUrl is an empty string", () => {
    const { getByText } = render(<VideoSection videoUrl="" />);
    expect(getByText(/No video added yet/i)).toBeTruthy();
  });
});

describe("VideoSection: upload type", () => {
  it("renders a <video> element for upload type", () => {
    const { container } = render(
      <VideoSection videoType="upload" videoUrl="https://cdn.test/clip.mp4" />,
    );
    expect(container.querySelector("video")).not.toBeNull();
  });

  it("includes a <source> with the supplied URL", () => {
    const { container } = render(
      <VideoSection videoType="upload" videoUrl="https://cdn.test/clip.mp4" />,
    );
    const source = container.querySelector("source");
    expect(source?.getAttribute("src")).toBe("https://cdn.test/clip.mp4");
    expect(source?.getAttribute("type")).toBe("video/mp4");
  });
});

describe("VideoSection: YouTube embed", () => {
  it("renders an iframe for a youtube.com/watch URL", () => {
    const { container } = render(
      <VideoSection
        videoType="youtube"
        videoUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
      />,
    );
    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("src")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("renders an iframe for a youtu.be short URL", () => {
    const { container } = render(
      <VideoSection
        videoType="youtube"
        videoUrl="https://youtu.be/dQw4w9WgXcQ"
      />,
    );
    const iframe = container.querySelector("iframe");
    expect(iframe?.getAttribute("src")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("renders an iframe for a youtube.com/embed URL", () => {
    const { container } = render(
      <VideoSection
        videoType="youtube"
        videoUrl="https://www.youtube.com/embed/dQw4w9WgXcQ"
      />,
    );
    const iframe = container.querySelector("iframe");
    expect(iframe?.getAttribute("src")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("renders invalid-URL message when YouTube URL has no recognizable video ID", () => {
    const { getByText } = render(
      <VideoSection videoType="youtube" videoUrl="https://www.youtube.com/channel/abc" />,
    );
    expect(getByText(/Invalid video URL/i)).toBeTruthy();
  });
});

describe("VideoSection: Vimeo embed", () => {
  it("renders an iframe for a vimeo.com URL", () => {
    const { container } = render(
      <VideoSection videoType="vimeo" videoUrl="https://vimeo.com/123456789" />,
    );
    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("src")).toContain("player.vimeo.com/video/123456789");
  });

  it("renders invalid-URL message when Vimeo URL has no numeric ID", () => {
    const { getByText } = render(
      <VideoSection videoType="vimeo" videoUrl="https://vimeo.com/channels/abc" />,
    );
    expect(getByText(/Invalid video URL/i)).toBeTruthy();
  });
});

describe("VideoSection: unknown videoType", () => {
  it("renders invalid-URL message when videoType is unrecognized", () => {
    const { getByText } = render(
      <VideoSection videoType="twitch" videoUrl="https://twitch.tv/foo" />,
    );
    expect(getByText(/Invalid video URL/i)).toBeTruthy();
  });
});

describe("VideoSection: caption", () => {
  it("renders the caption below the embed when provided", () => {
    const { getByText } = render(
      <VideoSection
        videoType="youtube"
        videoUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        caption="A great dance video"
      />,
    );
    expect(getByText("A great dance video")).toBeTruthy();
  });

  it("does not render a caption paragraph when caption is absent", () => {
    const { container } = render(
      <VideoSection
        videoType="youtube"
        videoUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
      />,
    );
    const italic = container.querySelector("p.italic");
    expect(italic).toBeNull();
  });

  it("decodes HTML entities in the caption", () => {
    const { getByText } = render(
      <VideoSection
        videoType="upload"
        videoUrl="https://cdn.test/v.mp4"
        caption="Jazz &amp; Blues"
      />,
    );
    expect(getByText("Jazz & Blues")).toBeTruthy();
  });
});

describe("VideoSection: description", () => {
  it.each([["youtube", "https://youtu.be/dQw4w9WgXcQ", "iframe", "title"], ["upload", "https://cdn.test/clip.mp4", "video", "aria-label"]])(
    "names a %s video for screen readers and assistants without drawing the text",
    (videoType, videoUrl, tag, attribute) => {
      const { container } = render(<VideoSection videoType={videoType} videoUrl={videoUrl} description="A bachata show on a stage" />);
      expect(container.querySelector(tag)?.getAttribute(attribute)).toBe("A bachata show on a stage");
      expect(container.textContent).not.toContain("A bachata show");
      const plain = render(<VideoSection videoType={videoType} videoUrl={videoUrl} />);
      expect(plain.container.querySelector(tag)?.getAttribute(attribute)).toBe("Video");
    },
  );
});
