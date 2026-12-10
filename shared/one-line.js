// A prompt written over several lines, as the one line that is sent: oneLine`…`.
export const oneLine = (strings, ...values) =>
  String.raw({ raw: strings }, ...values)
    .replace(/\s+/g, ' ')
    .trim();
