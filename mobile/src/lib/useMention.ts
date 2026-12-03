import { useState } from "react";

/** Keep suggestions open while typing a full name after @ (spaces allowed). */
const ACTIVE_MENTION_RE = /@([^\n@]*)$/;

export function useMention() {
  const [mentionedUserIds, setMentionedUserIds] = useState<string[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null); // null = picker hidden

  function onTextChange(text: string) {
    const match = text.match(ACTIVE_MENTION_RE);
    if (match) {
      // Trailing space after a finished mention closes the list.
      if (match[1].endsWith(" ")) {
        setMentionQuery(null);
      } else {
        setMentionQuery(match[1]);
      }
    } else {
      setMentionQuery(null);
    }
  }

  function selectMention(
    text: string,
    user: { id: string; name: string }
  ): string {
    const newText = text.replace(ACTIVE_MENTION_RE, `@${user.name} `);
    setMentionedUserIds((prev) =>
      prev.includes(user.id) ? prev : [...prev, user.id]
    );
    setMentionQuery(null);
    return newText;
  }

  function resetMentions() {
    setMentionedUserIds([]);
    setMentionQuery(null);
  }

  return { mentionedUserIds, mentionQuery, onTextChange, selectMention, resetMentions };
}
