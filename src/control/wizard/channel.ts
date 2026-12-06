// A Twitch channel as typed or pasted: "#Foo", " foo ", "https://www.twitch.tv/Foo" -> "foo".
export function normalizeChannel(input: unknown): string {
  return String(input == null ? '' : input)
    .replace(/\s+/g, '')
    .replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//i, '')
    .replace(/^#/, '')
    .toLowerCase();
}
