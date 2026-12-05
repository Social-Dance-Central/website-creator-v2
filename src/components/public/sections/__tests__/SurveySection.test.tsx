import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SurveySection from "../SurveySection";

const submitSurvey = vi.fn();
const surveyStatus = vi.fn();
// The phone's stored attendee session (anonymous or an account); null = none opened yet.
const attendeeSession: { current: { userId: string } | null } = { current: { userId: "u1" } };
vi.mock("@/lib/public/attendee-api", () => ({
  sharedAttendeeApi: () => ({ submitSurvey, surveyStatus, get session() { return attendeeSession.current; } }),
}));
vi.mock("@/lib/public/attendee-account", () => ({ sharedAccountApi: () => ({}) }));
// A signed-in account by default; `account.current = null` for an anonymous visitor.
const account: { current: { userId: string } | null } = { current: { userId: "u1" } };
vi.mock("@/hooks/public/use-attendee-account", () => ({ useAttendeeAccount: () => account.current }));

const BACKEND = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_x" };

const STEPS = [
  {
    id: "about",
    title: "About You",
    questions: [
      { id: "first", type: "single", label: "Was this your first time?", required: true, options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] },
    ],
  },
  {
    id: "app",
    title: "Web App",
    questions: [
      { id: "used", type: "single", label: "Did you use the app?", required: true, options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] },
      { id: "nav", type: "rating", label: "How easy was it to navigate?", required: true, scale: "ease", show_if: { question: "used", any_of: ["yes"] } },
      { id: "more", type: "text", label: "Anything else?" },
    ],
  },
];

function renderSurvey(props: Partial<Parameters<typeof SurveySection>[0]> = {}) {
  return render(
    <SurveySection
      surveyId="bb26"
      steps={STEPS}
      title="Help us shape the next chapter!"
      intro="This anonymous survey takes 8–10 minutes."
      closingTitle="Every dancer shapes our world."
      closing="Thank you!"
      rewardNote="+{points} point for {team}, counted towards 2027"
      backend={BACKEND}
      accountsEnabled
      {...props}
    />,
  );
}

describe("SurveySection", () => {
  beforeEach(() => {
    submitSurvey.mockReset();
    surveyStatus.mockReset();
    surveyStatus.mockResolvedValue({ status: "open", team: null, points: 1 });
    account.current = { userId: "u1" };
    attendeeSession.current = { userId: "u1" };
    window.localStorage.clear();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("walks through the steps with validation and conditional questions, then submits", async () => {
    submitSurvey.mockResolvedValueOnce({ status: "submitted", team: "Eledancers", points: 1, counted: true });
    renderSurvey();
    expect(screen.getByText("Help us shape the next chapter!")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start the survey" }));

    expect(await screen.findByText("Section 1 of 2")).toBeInTheDocument();
    // Moving to a new screen scrolls back up to the survey.
    expect(window.scrollTo).toHaveBeenCalled();
    // Next is refused until the required question is answered.
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Please answer this question.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Yes" }));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByText("Section 2 of 2")).toBeInTheDocument();
    // The navigation rating shows only for app users.
    expect(screen.queryByTestId("survey-question-nav")).not.toBeInTheDocument();
    const used = screen.getByTestId("survey-question-used");
    await userEvent.click(within(used).getByRole("radio", { name: "Yes" }));
    expect(screen.getByRole("group", { name: "How easy was it to navigate?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByText("Please answer this question.")).toBeInTheDocument();
    expect(submitSurvey).not.toHaveBeenCalled();
    // Switching to "No" hides (and un-requires) it.
    await userEvent.click(within(used).getByRole("radio", { name: "No" }));
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => { expect(screen.getByTestId("survey-done")).toBeInTheDocument(); });
    expect(submitSurvey).toHaveBeenCalledWith("bb26", { first: "yes", used: "no" });
    expect(screen.getByTestId("survey-reward")).toHaveTextContent("+1 point for Eledancers, counted towards 2027");
    expect(screen.getByText("Every dancer shapes our world.")).toBeInTheDocument();
    // The draft is gone once sent.
    expect(window.localStorage.getItem("sdc-survey-draft:bb26")).toBeNull();
  });

  it("keeps the answers on the device and resumes where the attendee left off", async () => {
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "yes" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Section 2 of 2")).toBeInTheDocument();
    expect(within(screen.getByTestId("survey-question-used")).getByRole("radio", { name: "Yes" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("radio", { name: "No" })).toHaveAttribute("aria-checked", "true");
  });

  it("tells an attendee who already answered, without letting them start again", async () => {
    surveyStatus.mockResolvedValue({ status: "submitted", team: "Piroufae", points: 1 });
    renderSurvey();
    expect(await screen.findByText("You already sent this survey — thank you!")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "See your result" }));
    expect(await screen.findByTestId("survey-reward")).toHaveTextContent("Piroufae");
    expect(screen.queryByText(/Section 1/)).not.toBeInTheDocument();
  });

  it("never asks an anonymous visitor to sign in and always shows the house point", async () => {
    account.current = null;
    attendeeSession.current = null;
    submitSurvey.mockResolvedValueOnce({ status: "submitted", team: null, points: 0, counted: false });
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "no" } }));
    renderSurvey({ rewardNote: "You won +{points} point for {team}!" });
    expect(screen.queryByText(/Sign in/i)).not.toBeInTheDocument();
    // A phone without a session yet is not asked on load (that would open one just for viewing)…
    expect(surveyStatus).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    // …but Start checks it before the first question.
    expect(surveyStatus).toHaveBeenCalledWith("bb26");
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    expect(await screen.findByTestId("survey-reward")).toHaveTextContent("You won +1 point for your house!");
    expect(submitSurvey).toHaveBeenCalledWith("bb26", { first: "no", used: "no" });
  });

  it("tells an anonymous session that already answered before it starts", async () => {
    account.current = null; // the app's anonymous session, never signed in
    surveyStatus.mockResolvedValue({ status: "submitted", team: null, points: 0 });
    renderSurvey();
    expect(await screen.findByText("You already sent this survey — thank you!")).toBeInTheDocument();
    expect(surveyStatus).toHaveBeenCalledWith("bb26");
  });

  it("shows a survey published closed up front, without asking the backend", async () => {
    renderSurvey({ open: false });
    expect(screen.getByText("This survey is closed. Thank you!")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start the survey|Continue/ })).not.toBeInTheDocument();
    await waitFor(() => { expect(surveyStatus).not.toHaveBeenCalled(); });
  });

  it("shows the closed state before the questions when the backend closed it (anonymous session)", async () => {
    account.current = null;
    surveyStatus.mockResolvedValue({ status: "closed", team: null, points: 0 });
    renderSurvey();
    expect(await screen.findByText("This survey is closed. Thank you!")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start the survey" })).not.toBeInTheDocument();
  });

  it("tells a visitor a full survey takes no more answers, on Start and before any question", async () => {
    account.current = null;
    attendeeSession.current = null;
    surveyStatus.mockResolvedValue({ status: "full", team: null, points: 0 });
    renderSurvey();
    await userEvent.click(screen.getByRole("button", { name: "Start the survey" }));
    expect(await screen.findByText("This survey is no longer taking answers. Thank you!")).toBeInTheDocument();
    expect(screen.queryByText(/Section 1/)).not.toBeInTheDocument();
  });

  it("explains a refused submission when the survey filled up meanwhile", async () => {
    submitSurvey.mockRejectedValueOnce(new Error("survey_full"));
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "no" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    expect(await screen.findByText("This survey is no longer taking answers.")).toBeInTheDocument();
  });

  it("sends once when Submit is tapped twice in the same frame", async () => {
    let finish: (v: unknown) => void = () => undefined;
    submitSurvey.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "no" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    const submit = await screen.findByRole("button", { name: "Submit" });
    // Two clicks before React re-renders (busy is still false for the second one).
    act(() => {
      submit.click();
      submit.click();
    });
    expect(submitSurvey).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ status: "submitted", team: null, points: 0, counted: false }); });
    expect(await screen.findByTestId("survey-done")).toBeInTheDocument();
    expect(submitSurvey).toHaveBeenCalledTimes(1);
  });

  it("scrolls back up when moving to the next section", async () => {
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 0, answers: { first: "yes" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: /Start the survey|Continue/ }));
    vi.mocked(window.scrollTo).mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Section 2 of 2")).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it("keeps the answers and explains when sending fails", async () => {
    submitSurvey.mockRejectedValueOnce(new Error("survey_closed"));
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "no" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    expect(await screen.findByText("This survey is closed.")).toBeInTheDocument();
    expect(window.localStorage.getItem("sdc-survey-draft:bb26")).not.toBeNull();
  });

  it("asks for a reload when the published survey no longer matches the sent answers (stale_answers)", async () => {
    submitSurvey.mockRejectedValueOnce(new Error("stale_answers"));
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "no" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    expect(await screen.findByText("This survey has changed. Please reload the page and answer again.")).toBeInTheDocument();
    expect(screen.queryByText("Please answer at least one question.")).not.toBeInTheDocument();
  });

  it("shows the generic could-not-be-sent message for an error code it does not know", async () => {
    // What an app published before a new code exists (e.g. stale_answers before schema 42) shows.
    submitSurvey.mockRejectedValueOnce(new Error("some_future_code"));
    window.localStorage.setItem("sdc-survey-draft:bb26", JSON.stringify({ step: 1, answers: { first: "no", used: "no" } }));
    renderSurvey();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    expect(await screen.findByText(/The survey could not be sent\./)).toBeInTheDocument();
  });

  it("stays on the introduction with a retry message when the status check fails", async () => {
    attendeeSession.current = null; // only Start asks
    surveyStatus.mockRejectedValueOnce(new Error("Failed to fetch"));
    renderSurvey();
    await userEvent.click(screen.getByRole("button", { name: "Start the survey" }));
    expect(await screen.findByText("Could not check the survey. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.getByTestId("survey-intro")).toBeInTheDocument();
    expect(screen.queryByText(/Section 1/)).not.toBeInTheDocument();
    // Start again: the check succeeds and the questions open.
    await userEvent.click(screen.getByRole("button", { name: "Start the survey" }));
    expect(await screen.findByText("Section 1 of 2")).toBeInTheDocument();
    expect(screen.queryByText("Could not check the survey. Check your connection and try again.")).not.toBeInTheDocument();
  });

  it("shows no Other text field when its key is another question's id", async () => {
    renderSurvey({
      steps: [{ id: "s", title: "S", questions: [
        { id: "visit", type: "single", label: "Visit?", options: [{ id: "x", label: "Something else", other: true }] },
        { id: "visit__other", type: "text", label: "Anything else?" },
        { id: "came", type: "single", label: "Came?", options: [{ id: "y", label: "Other way", other: true }] },
      ] }],
    });
    await userEvent.click(screen.getByRole("button", { name: "Start the survey" }));
    await userEvent.click(await screen.findByRole("radio", { name: "Something else" }));
    expect(screen.queryByRole("textbox", { name: "Visit? — other" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Anything else?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Other way" }));
    expect(screen.getByRole("textbox", { name: "Came? — other" })).toBeInTheDocument();
  });

  it("in the editor preview walks through to the closing message without sending", async () => {
    renderSurvey({ isPreview: true, backend: null });
    await userEvent.click(screen.getByRole("button", { name: "Start the survey" }));
    await userEvent.click(screen.getByRole("radio", { name: "Yes" }));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(within(screen.getByTestId("survey-question-used")).getByRole("radio", { name: "No" }));
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByText("Preview — nothing was sent.")).toBeInTheDocument();
    expect(submitSurvey).not.toHaveBeenCalled();
    expect(surveyStatus).not.toHaveBeenCalled();
  });

  it("works without the Accounts feature (anonymous answers)", () => {
    renderSurvey({ accountsEnabled: false });
    expect(screen.getByRole("button", { name: "Start the survey" })).toBeInTheDocument();
  });

  it("shows only the introduction when the app has no backend", () => {
    renderSurvey({ backend: null });
    expect(screen.getByText("The survey opens once the festival app is connected.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start the survey" })).not.toBeInTheDocument();
  });

  it("says a survey published closed is closed even when the app has no backend", () => {
    renderSurvey({ backend: null, open: false });
    expect(screen.getByText("This survey is closed. Thank you!")).toBeInTheDocument();
    expect(screen.queryByText("The survey opens once the festival app is connected.")).not.toBeInTheDocument();
  });

  it("checks the status once when Start is tapped repeatedly, and keeps Start disabled meanwhile", async () => {
    attendeeSession.current = null; // no session yet: only Start asks
    let answer: (v: unknown) => void = () => undefined;
    surveyStatus.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    surveyStatus.mockResolvedValue({ status: "open", team: null, points: 1 });
    renderSurvey();
    const start = screen.getByRole("button", { name: "Start the survey" });
    // Two taps in one frame, then a third once React re-rendered.
    act(() => {
      start.click();
      start.click();
    });
    expect(start).toBeDisabled();
    act(() => { start.click(); });
    expect(surveyStatus).toHaveBeenCalledTimes(1);
    // The one check says full: the questions never show, whatever arrives later.
    await act(async () => { answer({ status: "full", team: null, points: 0 }); });
    expect(await screen.findByText("This survey is no longer taking answers. Thank you!")).toBeInTheDocument();
    expect(screen.queryByText(/Section 1/)).not.toBeInTheDocument();
    expect(surveyStatus).toHaveBeenCalledTimes(1);
  });
});
