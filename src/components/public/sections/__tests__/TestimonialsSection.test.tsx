import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import TestimonialsSection from "../TestimonialsSection";
import { toTestimonialItems } from "@/lib/public/section-items";

describe("TestimonialsSection — empty state", () => {
  it("renders the empty state when no testimonials are provided", () => {
    const { getByText } = render(<TestimonialsSection />);
    expect(getByText("No testimonials added yet")).toBeTruthy();
  });

  it("renders the empty state when testimonials is an empty array", () => {
    const { getByText } = render(<TestimonialsSection testimonials={[]} />);
    expect(getByText("No testimonials added yet")).toBeTruthy();
  });

  it("renders the empty state when all items are invalid (missing authorName)", () => {
    const { getByText } = render(
      <TestimonialsSection testimonials={toTestimonialItems([{ quote: "Great!" }, null, 42])} />,
    );
    expect(getByText("No testimonials added yet")).toBeTruthy();
  });
});

describe("TestimonialsSection — single testimonial", () => {
  const item = { authorName: "Alice", quote: "Amazing classes!" };

  it("renders the author name", () => {
    const { getByText } = render(<TestimonialsSection testimonials={[item]} />);
    expect(getByText("Alice")).toBeTruthy();
  });

  it("renders the first letter of the author name as avatar when no image is provided", () => {
    const { getByText } = render(<TestimonialsSection testimonials={[item]} />);
    expect(getByText("A")).toBeTruthy();
  });

  it("renders the author title when provided", () => {
    const withTitle = { ...item, authorTitle: "Salsa Instructor" };
    const { getByText } = render(
      <TestimonialsSection testimonials={[withTitle]} />,
    );
    expect(getByText("Salsa Instructor")).toBeTruthy();
  });

  it("does not render the author title when not provided", () => {
    const { queryByText } = render(<TestimonialsSection testimonials={[item]} />);
    expect(queryByText("Salsa Instructor")).toBeNull();
  });
});

describe("TestimonialsSection — author image", () => {
  it("renders an img element when authorImage is provided", () => {
    const item = {
      authorName: "Bob",
      quote: "Loved it!",
      authorImage: "https://example.com/bob.jpg",
    };
    const { getByAltText } = render(<TestimonialsSection testimonials={[item]} />);
    expect(getByAltText("Bob")).toBeTruthy();
  });

  it("renders the avatar initial when authorImage is not provided", () => {
    const item = { authorName: "Carol", quote: "Great!" };
    const { getByText } = render(<TestimonialsSection testimonials={[item]} />);
    expect(getByText("C")).toBeTruthy();
  });
});

describe("TestimonialsSection — rating stars", () => {
  it("renders 5 star icons when rating is 5", () => {
    const item = { authorName: "Dave", quote: "Perfect!", rating: 5 };
    const { container } = render(<TestimonialsSection testimonials={[item]} />);
    // Stars are SVG elements inside the star container div
    const svgs = container.querySelectorAll("svg");
    // 5 stars rendered
    expect(svgs.length).toBeGreaterThanOrEqual(5);
  });

  it("does not render stars when rating is 0", () => {
    const item = { authorName: "Eve", quote: "OK", rating: 0 };
    const { container } = render(<TestimonialsSection testimonials={[item]} />);
    // The star flex container (gap-1 mb-4) should not exist when rating=0
    const starDiv = container.querySelector(".flex.gap-1.mb-4");
    expect(starDiv).toBeNull();
  });

  it("does not render stars when rating is undefined", () => {
    const item = { authorName: "Frank", quote: "Nice" };
    const { container } = render(<TestimonialsSection testimonials={[item]} />);
    const starDiv = container.querySelector(".flex.gap-1.mb-4");
    expect(starDiv).toBeNull();
  });
});

describe("TestimonialsSection — quote rendering", () => {
  it("renders the quote text", () => {
    const item = { authorName: "Grace", quote: "Wonderful experience" };
    const { container } = render(<TestimonialsSection testimonials={[item]} />);
    expect(container.textContent).toContain("Wonderful experience");
  });

  it("does not render a quote block when quote is blank (whitespace only)", () => {
    const item = { authorName: "Henry", quote: "   " };
    const { container } = render(<TestimonialsSection testimonials={[item]} />);
    // The italic rich-text quote div should not appear
    const italic = container.querySelector(".italic");
    expect(italic).toBeNull();
  });

  it("does not render a quote block when quote is empty string", () => {
    const item = { authorName: "Iris", quote: "" };
    const { container } = render(<TestimonialsSection testimonials={[item]} />);
    const italic = container.querySelector(".italic");
    expect(italic).toBeNull();
  });
});

describe("TestimonialsSection — multiple testimonials", () => {
  it("renders all valid testimonials", () => {
    const items = [
      { authorName: "Jake", quote: "Great!" },
      { authorName: "Kim", quote: "Loved it!" },
      { authorName: "Leo", quote: "Amazing!" },
    ];
    const { getByText } = render(<TestimonialsSection testimonials={toTestimonialItems(items)} />);
    expect(getByText("Jake")).toBeTruthy();
    expect(getByText("Kim")).toBeTruthy();
    expect(getByText("Leo")).toBeTruthy();
  });

  it("filters out invalid testimonials (missing authorName) but renders valid ones", () => {
    const items = [
      { authorName: "Valid Person", quote: "Yes!" },
      { quote: "No author name" },
      null,
    ];
    const { getByText, queryByText } = render(
      <TestimonialsSection testimonials={toTestimonialItems(items)} />,
    );
    expect(getByText("Valid Person")).toBeTruthy();
    expect(queryByText("No author name")).toBeNull();
  });
});

describe("TestimonialsSection — effectiveColors", () => {
  it("renders without crashing when effectiveColors are provided", () => {
    const item = {
      authorName: "Maria",
      quote: "Excellent!",
      rating: 4,
      authorTitle: "Student",
    };
    const { getByText } = render(
      <TestimonialsSection
        testimonials={[item]}
        effectiveColors={{
          primary: "#3b82f6",
          cardBackground: "#1e293b",
          cardText: "#f8fafc",
          border: "#334155",
          secondaryText: "#94a3b8",
        }}
      />,
    );
    expect(getByText("Maria")).toBeTruthy();
  });
});
