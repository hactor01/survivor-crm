import { describe, expect, it } from "vitest";
import { scheduleDates } from "@/lib/contracts/schedule";
import { renderTemplate, templateVariables } from "@/lib/contracts/template";

describe("sözleşme şablonu", () => {
  it("değişkenleri doldurur, eksikleri işaretler", () => {
    const r = renderTemplate("{{ sirket_unvan }} ile {{musteri_unvan}} arasında {{bilinmeyen}} {{musteri_vkn}}", {
      sirket_unvan: "Survivor Bilişim",
      musteri_unvan: "Örnek A.Ş.",
      musteri_vkn: "",
    });
    expect(r.text).toBe("Survivor Bilişim ile Örnek A.Ş. arasında [eksik: bilinmeyen] [eksik: musteri_vkn]");
    expect(r.missing).toEqual(["bilinmeyen", "musteri_vkn"]);
    expect(templateVariables("{{a}} {{b}} {{a}}")).toEqual(["a", "b"]);
  });
});

describe("ödeme planı", () => {
  it("aylık, ay sonu kayması", () => {
    expect(scheduleDates("MONTHLY", "2027-01-31", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  it("3 aylık ve yıllık", () => {
    expect(scheduleDates("QUARTERLY", "2027-01-01", "2027-12-31")).toEqual(["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01"]);
    expect(scheduleDates("YEARLY", "2027-01-01", "2029-12-31")).toEqual(["2027-01-01", "2028-01-01", "2029-01-01"]);
  });
  it("tek seferlik, yok ve bitişsiz", () => {
    expect(scheduleDates("ONE_TIME", "2027-05-01", null)).toEqual(["2027-05-01"]);
    expect(scheduleDates("NONE", "2027-05-01", null)).toEqual([]);
    expect(scheduleDates("MONTHLY", "2027-05-01", null)).toHaveLength(12);
  });
});
