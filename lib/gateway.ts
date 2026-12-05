/** Name of a finance config's gateway as an admin reads it: the seeded placeholder means money is sent by hand. */
export function gatewayLabel(name: string, t: (key: string) => string): string {
  return name.startsWith("SEED_STUB") ? t("admin.financeConfigs.gatewayStub") : name;
}
