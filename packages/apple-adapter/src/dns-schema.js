// Apple DNS schema only. No WireGuard, ProxyPin, or shared-target schema definitions.
function generateUuid() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export const APPLE_DNS_DECLARATION_TYPE = "com.apple.configuration.network.dns-settings";
const isString = value => typeof value === "string" && value.trim().length > 0;

function requireHttps(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") throw new TypeError("Apple DNS ServerURL must use https:// for DNSProtocol HTTPS.");
    return url.toString();
  } catch (error) {
    if (error instanceof TypeError && error.message.includes("Apple DNS ServerURL")) throw error;
    throw new TypeError("Apple DNS ServerURL must be a valid https:// URL.");
  }
}

function validateProtocol(protocol) {
  const value = String(protocol || "").toUpperCase();
  if (value !== "HTTPS" && value !== "TLS") throw new TypeError("Apple DNSProtocol must be HTTPS or TLS.");
  return value;
}

export function compileAppleDnsSettings(commands = []) {
  if (!Array.isArray(commands)) throw new TypeError("Apple DNS commands must be an array.");
  const flatCommands = commands.flatMap(item => Array.isArray(item?.commands) ? item.commands : [item]);
  const settings = {};
  for (const command of flatCommands) {
    if (!command || command.target !== "apple") continue;
    switch (command.command) {
      case "DNSProtocol": settings.DNSProtocol = validateProtocol(command.value); break;
      case "ServerURL": settings.ServerURL = requireHttps(command.value); break;
      case "ServerAddresses":
        if (!Array.isArray(command.value)) throw new TypeError("Apple ServerAddresses must be an array.");
        settings.ServerAddresses = command.value.filter(isString); break;
      case "ServerName":
        if (!isString(command.value)) throw new TypeError("Apple ServerName must be a non-empty string.");
        settings.ServerName = command.value.trim(); break;
      case "SupplementalMatchDomains":
        if (!Array.isArray(command.value)) throw new TypeError("Apple SupplementalMatchDomains must be an array.");
        settings.SupplementalMatchDomains = command.value.filter(isString); break;
      case "AllowFailover":
        if (typeof command.value !== "boolean") throw new TypeError("Apple AllowFailover must be boolean.");
        settings.AllowFailover = command.value; break;
      default: throw new TypeError("Unsupported Apple DNS command: " + command.command);
    }
  }
  if (!settings.DNSProtocol) throw new TypeError("Apple DNSProtocol is required.");
  if (settings.DNSProtocol === "HTTPS" && !settings.ServerURL) throw new TypeError("Apple DNSProtocol HTTPS requires ServerURL.");
  if (settings.DNSProtocol === "TLS" && !settings.ServerName) throw new TypeError("Apple DNSProtocol TLS requires ServerName.");
  return Object.freeze(settings);
}

export function compileAppleDnsDeclaration(commands, options = {}) {
  const settings = compileAppleDnsSettings(commands);
  const visibleName = isString(options.visibleName) ? options.visibleName.trim() : "DNS Settings";
  const identifier = isString(options.identifier) ? options.identifier.trim() : generateUuid();
  const serverToken = isString(options.serverToken) ? options.serverToken.trim() : generateUuid();
  return { Type: APPLE_DNS_DECLARATION_TYPE, Identifier: identifier, ServerToken: serverToken, Payload: { VisibleName: visibleName, DNSSettings: settings } };
}
