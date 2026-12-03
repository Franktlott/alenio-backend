import React from "react";
import { Text } from "react-native";

/**
 * Mentions are inserted as `@Full Name` (spaces allowed). Highlight the
 * whole name: `@` + first token, then any following Capitalized name parts.
 * Stops before lowercase words like "today" / "is".
 */
const MENTION_RE = /@\S+(?:\s+[A-Z][\w'-]*)*/g;

export function renderMentionText(
  content: string,
  _currentUserId?: string,
  messageStyle?: object,
  isOwn?: boolean,
) {
  const mentionColor = isOwn ? "#4361EE" : "#2563EB";
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(MENTION_RE.source, MENTION_RE.flags);

  while ((match = re.exec(content)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Text key={`t-${lastIndex}`} style={messageStyle}>
          {content.slice(lastIndex, match.index)}
        </Text>,
      );
    }
    nodes.push(
      <Text
        key={`m-${match.index}`}
        style={[messageStyle, { color: mentionColor, fontWeight: "700" }]}
      >
        {match[0]}
      </Text>,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    nodes.push(
      <Text key={`t-${lastIndex}`} style={messageStyle}>
        {content.slice(lastIndex)}
      </Text>,
    );
  }

  if (nodes.length === 0) {
    return (
      <Text style={messageStyle}>{content}</Text>
    );
  }

  return <>{nodes}</>;
}
