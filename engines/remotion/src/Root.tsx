import React from "react";
import { Composition } from "remotion";
import { StoryMovie } from "./StoryMovie";
import type { TimingsData } from "../../../studio/src/types";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="StoryMovie"
      component={StoryMovie as unknown as React.FC<Record<string, unknown>>}
      durationInFrames={1}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{} as TimingsData}
      calculateMetadata={({ props }) => {
        const t = props as unknown as TimingsData;
        return {
          durationInFrames: Math.max(1, t.total_frames || 1),
          fps: t.fps || 30,
        };
      }}
    />
  );
};
