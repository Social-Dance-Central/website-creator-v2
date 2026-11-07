import { describe, expect, it } from "vitest";
import { buildTicketRows, guessMapping, parseCsv, ticketSourceId } from "../ticket-import";

describe("parseCsv", () => {
  it("reads quoted fields, doubled quotes, line breaks inside quotes, CRLF and a BOM", () => {
    const text = '﻿Ticket ID,Name,Notes\r\nTT-1,"Garcia, Maria","says ""hi""\nthen leaves"\r\n\r\nTT-2,Ben,\r\n';
    expect(parseCsv(text)).toEqual([
      ["Ticket ID", "Name", "Notes"],
      ["TT-1", "Garcia, Maria", 'says "hi"\nthen leaves'],
      ["TT-2", "Ben", ""],
    ]);
  });

  it("picks the separator Excel used (semicolon, tab) from the header line", () => {
    expect(parseCsv("Ticket;Email\nA1;a@x.test")).toEqual([["Ticket", "Email"], ["A1", "a@x.test"]]);
    expect(parseCsv("Ticket\tEmail\nA1\ta@x.test")).toEqual([["Ticket", "Email"], ["A1", "a@x.test"]]);
    expect(parseCsv('"A;B",C\n1,2')).toEqual([["A;B", "C"], ["1", "2"]]);
  });

  it("keeps a last line without a line break", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("guessMapping", () => {
  it("maps a typical Ticket Tailor style export", () => {
    const headers = ["Order ID", "Ticket ID", "Barcode", "Ticket type", "First name", "Last name", "Email", "Buyer email", "Status"];
    expect(guessMapping(headers)).toEqual({
      external_id: 1, order_ref: 0, ticket_type: 3, first_name: 4, last_name: 5, full_name: null, holder_email: 6, buyer_email: 7, status: 8,
    });
  });

  it("maps a Spanish spreadsheet and falls back to the barcode for the id", () => {
    const headers = ["Localizador", "Nombre", "Apellidos", "Correo electrónico", "Tipo de entrada", "Pedido"];
    expect(guessMapping(headers)).toMatchObject({ external_id: 0, first_name: 1, last_name: 2, holder_email: 3, ticket_type: 4, order_ref: 5 });
    expect(guessMapping(["Barcode", "Attendee name", "E-mail"])).toMatchObject({ external_id: 0, full_name: 1, holder_email: 2 });
  });

  it("uses each column for one field only and leaves unknown fields empty", () => {
    const mapping = guessMapping(["Email"]);
    expect(mapping.holder_email).toBe(0);
    expect(mapping.buyer_email).toBeNull();
    expect(mapping.external_id).toBeNull();
  });
});

describe("buildTicketRows", () => {
  const mapping = guessMapping(["Ticket ID", "First name", "Last name", "Email", "Buyer email", "Ticket type", "Order ID", "Status"]);

  it("joins first and last names, keeps empty cells as null and maps cancelled statuses to void", () => {
    const { rows, withoutId } = buildTicketRows(
      [
        ["TT-1", " Maria ", "Garcia", "maria@x.test", "", "Full pass", "O-1", "Valid"],
        ["TT-2", "", "", "", "buyer@x.test", "", "O-2", "Refunded"],
        ["", "No", "Id", "", "", "", "", ""],
        ["TT-3", "Ben", "", "", "", "", "", "Cancelada"],
      ],
      mapping,
    );
    expect(withoutId).toBe(1);
    expect(rows).toEqual([
      { external_id: "TT-1", holder_name: "Maria Garcia", holder_email: "maria@x.test", buyer_email: null, ticket_type: "Full pass", order_ref: "O-1", status: "valid" },
      { external_id: "TT-2", holder_name: null, holder_email: null, buyer_email: "buyer@x.test", ticket_type: null, order_ref: "O-2", status: "void" },
      { external_id: "TT-3", holder_name: "Ben", holder_email: null, buyer_email: null, ticket_type: null, order_ref: null, status: "void" },
    ]);
  });

  it("prefers a full name column over first and last", () => {
    const m = { ...guessMapping(["Ticket ID", "Name", "First name"]) };
    expect(buildTicketRows([["T", "Maria Garcia", "Maria"]], m).rows[0]?.holder_name).toBe("Maria Garcia");
  });
});

describe("ticketSourceId", () => {
  it("turns a platform name into the project's source id", () => {
    expect(ticketSourceId("Ticket Tailor")).toBe("ticket-tailor");
    expect(ticketSourceId("  Entradas Atrápalo! ")).toBe("entradas-atrapalo");
    expect(ticketSourceId("!!!")).toBe("");
    expect(ticketSourceId("x".repeat(60))).toHaveLength(40);
  });
});
