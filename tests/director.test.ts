import { describe, it, expect } from "vitest";
import { validate, type Blueprint } from "@/lib/server/director";

const bp = (scenes: number, title = "Rain on a Cabin Roof"): Blueprint => ({
  project_metadata: { niche_category: "x", target_duration_minutes: 0, use_native_video_audio: false, mood_keywords: [] },
  visual_scenes: Array.from({ length: scenes }, (_, i) => ({ scene_number: 9, chapter_title: `05:00 - Part ${i + 1}`, duration_minutes: 1, image_prompt_flux: "img", video_motion_prompt: "rain falling" })),
  audio_architecture: { continuous_bed: [], random_triggers: [], whisper_script: { enabled: false, text: "" } },
  youtube_seo_packaging: { title, thumbnail_prompt: "", description: "", tags: ["a", "a", "b"], shorts_hook_caption: "" },
});

describe("AI Director plan validation", () => {
  it("rewrites chapter timestamps and equal scene durations", () => {
    const v = validate(bp(4), 4, 120);
    expect(v.visual_scenes.map((s) => s.chapter_title.split(" - ")[0])).toEqual(["00:00:00", "00:30:00", "01:00:00", "01:30:00"]);
    expect(v.visual_scenes.every((s) => s.duration_minutes === 30)).toBe(true);
    expect(v.visual_scenes.map((s) => s.scene_number)).toEqual([1, 2, 3, 4]);
  });
  it("trims extra scenes to the requested count", () => expect(validate(bp(6), 4, 60).visual_scenes).toHaveLength(4));
  it("forces the locked-camera instruction for seamless loops", () => {
    expect(validate(bp(4), 4, 60).visual_scenes.every((s) => s.video_motion_prompt.includes("static locked tripod shot"))).toBe(true);
  });
  it("keeps titles within 70 characters and de-duplicates tags", () => {
    const v = validate(bp(4, "x".repeat(90)), 4, 60);
    expect(v.youtube_seo_packaging.title.length).toBeLessThanOrEqual(70);
    expect(v.youtube_seo_packaging.tags).toEqual(["a", "b"]);
  });
  it("rejects a blueprint without scenes", () => {
    expect(() => validate({ ...bp(0) }, 4, 60)).toThrow();
  });
});

import { sceneCount } from "@/lib/plans";
import { withChapters } from "@/lib/youtube-meta";
describe("1-2 scene videos", () => {
  it("accepts 1, 2, 4 and 6 scenes only", () => {
    expect([1, 2, 4, 6, 3, 0, "6", undefined].map(sceneCount)).toEqual([1, 2, 4, 6, 4, 4, 6, 4]);
  });
  it("plans one scene for the whole video", () => {
    const v = validate(bp(3), 1, 180);
    expect(v.visual_scenes).toHaveLength(1);
    expect(v.visual_scenes[0].duration_minutes).toBe(180);
  });
  it("lists no chapters under 3 scenes and drops the AI's timestamps", () => {
    const d = withChapters("Rain on the roof.\n00:00 Intro\n01:00:00 Part 2\nSleep well.", [{ title: "A", seconds: 3600 }, { title: "B", seconds: 3600 }]);
    expect(d).toBe("Rain on the roof.\nSleep well.");
  });
});
