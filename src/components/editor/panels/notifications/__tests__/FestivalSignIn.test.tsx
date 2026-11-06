/**
 * The organizer sign-in (Notifications → Database login, Schedule → Teams) shows the festival
 * project's errors in the editor's language through organizerErrorMessage, never the organizer
 * API's English `message` (wave 9.6).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { activateEditorLocale } from "@/i18n/i18n";
import { OrganizerApiError, type OrganizerApi } from "@/lib/public/organizer-api";
import { useAuthStore } from "@/store/auth-store";
import { FestivalSignIn } from "../FestivalSignIn";

function fakeApi(over: Partial<Record<"requestCode" | "verifyCode", () => Promise<unknown>>> = {}) {
  return {
    session: null,
    onSession: () => () => undefined,
    requestCode: vi.fn(over.requestCode ?? (() => Promise.resolve())),
    verifyCode: vi.fn(over.verifyCode ?? (() => Promise.resolve())),
    signOut: vi.fn(() => Promise.resolve()),
  } as unknown as OrganizerApi;
}

afterEach(async () => {
  await activateEditorLocale("en");
});

describe("FestivalSignIn errors", () => {
  it("shows a refused email and a wrong code in the editor's language", async () => {
    await activateEditorLocale("es");
    useAuthStore.setState({ user: { id: "u1", email: "not-an-email" } } as never);
    const api = fakeApi({
      requestCode: () => Promise.reject(new OrganizerApiError("invalid", 400, "Enter a valid email address.", "", "bad_email")),
    });
    const { unmount } = render(<FestivalSignIn api={api} />);
    await userEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByText("Escribe un correo electrónico válido.")).toBeInTheDocument();
    expect(screen.queryByText("Enter a valid email address.")).not.toBeInTheDocument();
    unmount();

    useAuthStore.setState({ user: { id: "u1", email: "org@fest.test" } } as never);
    const wrong = fakeApi({
      verifyCode: () => Promise.reject(new OrganizerApiError("invalid", 403, "That code is wrong or has expired. Request a new one.", "", "code_wrong")),
    });
    render(<FestivalSignIn api={wrong} />);
    await userEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    await userEvent.type(await screen.findByRole("textbox"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Ese código no es correcto o ha caducado. Pide uno nuevo.")).toBeInTheDocument();
    expect(screen.queryByText(/That code is wrong/)).not.toBeInTheDocument();
  });

  it("names an offline project by kind, in Spanish", async () => {
    await activateEditorLocale("es");
    useAuthStore.setState({ user: { id: "u1", email: "org@fest.test" } } as never);
    const api = fakeApi({ requestCode: () => Promise.reject(new OrganizerApiError("network", 0, "No connection.")) });
    render(<FestivalSignIn api={api} />);
    await userEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByText("No hay conexión con el proyecto del festival. Comprueba tu conexión a internet y vuelve a intentarlo.")).toBeInTheDocument();
    expect(screen.queryByText("No connection.")).not.toBeInTheDocument();
  });
});
