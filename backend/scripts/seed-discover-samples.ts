/**
 * Dev-only sample Explore (Discover) articles.
 *
 *   bun run scripts/seed-discover-samples.ts
 *
 * Idempotent: re-running updates the same articles (matched by slug).
 * Refuses to run unless DATABASE_URL points at the Dev Neon host.
 */
import {
  readingTimeMinutes,
  sanitizeDiscoverDoc,
  type DiscoverDoc,
} from "../src/lib/discover-document";

const DEV_DB_HOST = "ep-hidden-hall-anujbvc0-pooler.c-6.us-east-1.aws.neon.tech";

function assertDev(): void {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) throw new Error("DATABASE_URL is missing");
  const host = new URL(raw.replace(/^postgres(ql)?:/i, "http:")).hostname;
  if (host !== DEV_DB_HOST) {
    throw new Error(`Refusing to seed: "${host}" is not the Dev database host`);
  }
}

const text = (value: string) => ({ type: "text", text: value });
const bold = (value: string) => ({ type: "text", text: value, marks: [{ type: "bold" }] });
const p = (...inline: unknown[]) => ({ type: "paragraph", content: inline });
const h2 = (value: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [text(value)],
});
const bullets = (items: string[]) => ({
  type: "bulletList",
  content: items.map((item) => ({ type: "listItem", content: [p(text(item))] })),
});
const callout = (title: string, body: string, icon = "lightbulb", tone = "purple") => ({
  type: "discoverCallout",
  attrs: { icon, tone, title, text: body, layout: "full" },
});
const checklist = (title: string, items: string[]) => ({
  type: "discoverChecklist",
  attrs: { icon: "check", tone: "green", title, items, layout: "full" },
});

type Sample = {
  slug: string;
  title: string;
  excerpt: string;
  category: { slug: string; name: string; description: string; order: number };
  blocks: unknown[];
};

const SAMPLES: Sample[] = [
  {
    slug: "3-ways-to-build-stronger-frontline-teams",
    title: "3 Ways to Build Stronger Frontline Teams",
    excerpt:
      "Small, repeatable habits that make shifts run smoother and keep your best people.",
    category: {
      slug: "leadership",
      name: "Leadership",
      description: "Practical ideas for leading frontline teams.",
      order: 1,
    },
    blocks: [
      p(
        text(
          "Strong teams are rarely built in big moments. They are built in the ten minutes before a shift, in how a mistake is handled, and in whether people feel seen. Here are three habits you can start this week.",
        ),
      ),
      h2("1. Start every shift with a clear picture"),
      p(
        text(
          "People do their best work when they know what good looks like today. Share the top two priorities, who is covering what, and one thing to watch out for.",
        ),
      ),
      bullets([
        "Name the two things that matter most this shift.",
        "Say who owns each area, out loud.",
        "Flag one risk (a delivery, a short-staffed hour, a new product).",
      ]),
      h2("2. Make feedback small and frequent"),
      p(
        text("Waiting for a review makes feedback feel heavy. Instead, give "),
        bold("one specific observation"),
        text(
          " within a day: what you saw, why it mattered, and what to do more of. Keep it under a minute.",
        ),
      ),
      callout(
        "Try this",
        "Replace \u201cGood job\u201d with \u201cThe way you greeted that customer and walked them to the aisle made them feel looked after.\u201d",
      ),
      h2("3. Notice wins before people ask"),
      p(
        text(
          "Recognition does not need a ceremony. A quick note, a shout-out in the huddle, or a recognition in Alenio tells people their effort is visible.",
        ),
      ),
      checklist("This week", [
        "Run a 5-minute huddle on each shift",
        "Give one piece of specific feedback per person",
        "Recognize at least three wins",
      ]),
    ],
  },
  {
    slug: "run-a-five-minute-pre-shift-huddle",
    title: "How to Run a 5-Minute Pre-Shift Huddle",
    excerpt:
      "A simple structure that keeps everyone aligned without slowing down the floor.",
    category: {
      slug: "team-culture",
      name: "Team Culture",
      description: "Habits that build trust and momentum on the floor.",
      order: 2,
    },
    blocks: [
      p(
        text(
          "A good huddle is short, standing, and useful. If people leave knowing their role and feeling ready, it did its job.",
        ),
      ),
      h2("The 5-minute structure"),
      bullets([
        "Minute 1: Welcome and one win from the last shift.",
        "Minutes 2\u20133: Today\u2019s priorities and assignments.",
        "Minute 4: Safety or service reminder (just one).",
        "Minute 5: Questions, then a clear \u201clet\u2019s go.\u201d",
      ]),
      callout(
        "Keep it moving",
        "If a topic needs more than a minute, take it to a one-on-one afterward. The huddle is for alignment, not problem-solving.",
        "clock",
        "blue",
      ),
      h2("Make it stick"),
      p(
        text(
          "Hold it at the same time and place every shift. Rotate who shares the win so everyone has a voice. Over a few weeks, people start arriving ready for it.",
        ),
      ),
    ],
  },
  {
    slug: "give-feedback-that-sticks",
    title: "Give Feedback That Sticks",
    excerpt:
      "A three-part approach to coaching conversations people actually remember.",
    category: {
      slug: "coaching",
      name: "Coaching",
      description: "Develop your people with clear, kind coaching.",
      order: 3,
    },
    blocks: [
      p(
        text(
          "The best feedback is specific, timely, and about the work, not the person. Use this simple three-part pattern.",
        ),
      ),
      h2("Situation, impact, next step"),
      bullets([
        "Situation: what you saw, in plain language.",
        "Impact: what it did for the customer, the team, or the goal.",
        "Next step: what to keep doing or try next time.",
      ]),
      callout(
        "Example",
        "\u201cDuring the rush, you restocked the front endcap before it ran out. That kept the line moving. Keep doing that, and let me know if you need help prioritizing.\u201d",
        "message",
        "teal",
      ),
      h2("Check for understanding"),
      p(
        text(
          "Finish by asking, \u201cWhat is your takeaway?\u201d Their words tell you whether the message landed.",
        ),
      ),
    ],
  },
  {
    slug: "recognize-wins-without-slowing-the-floor",
    title: "Recognize Wins Without Slowing Down the Floor",
    excerpt:
      "Quick ways to celebrate great work in the flow of a busy day.",
    category: {
      slug: "team-culture",
      name: "Team Culture",
      description: "Habits that build trust and momentum on the floor.",
      order: 2,
    },
    blocks: [
      p(
        text(
          "Recognition works best when it is fast, specific, and public enough to matter. It should never feel like one more task.",
        ),
      ),
      h2("Three 30-second moves"),
      bullets([
        "A shout-out during the huddle for one specific action.",
        "A handwritten note left at their station.",
        "A recognition in Alenio so the whole team can see it.",
      ]),
      checklist("Make it a habit", [
        "Pick a daily time to look for a win",
        "Be specific about what they did",
        "Share it where others can see it",
      ]),
      callout(
        "Why it matters",
        "People who feel recognized are more likely to stay, and to help others succeed.",
        "heart",
        "pink",
      ),
    ],
  },
];

async function main(): Promise<void> {
  assertDev();
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    let created = 0;
    let updated = 0;
    for (const [index, sample] of SAMPLES.entries()) {
      const category = await prisma.discoverCategory.upsert({
        where: { slug: sample.category.slug },
        update: {},
        create: {
          slug: sample.category.slug,
          name: sample.category.name,
          description: sample.category.description,
          displayOrder: sample.category.order,
          isActive: true,
        },
      });
      const doc = sanitizeDiscoverDoc({
        type: "doc",
        content: sample.blocks,
      }) as DiscoverDoc;
      const data = {
        title: sample.title,
        excerpt: sample.excerpt,
        content: doc as unknown as object,
        categoryId: category.id,
        status: "published",
        isFeatured: true,
        featuredInCategory: false,
        displayOrder: index,
        readingTimeMinutes: Math.max(1, readingTimeMinutes(doc)),
        authorName: "",
        publishedAt: new Date(Date.now() - index * 60 * 60 * 1000),
      };
      const existing = await prisma.discoverArticle.findUnique({
        where: { slug: sample.slug },
        select: { id: true },
      });
      if (existing) {
        await prisma.discoverArticle.update({
          where: { id: existing.id },
          data,
        });
        updated += 1;
      } else {
        await prisma.discoverArticle.create({
          data: { ...data, slug: sample.slug },
        });
        created += 1;
      }
    }
    console.log(`Sample Explore articles: ${created} created, ${updated} updated.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
