/*
  A church's own mark on O1: its uploaded logo, or its initials when it has
  none. Only O1 shows this — every other owner screen names the church in
  text and never repeats this avatar, so it is not something to go looking
  to reuse everywhere.
*/

import { churchInitials } from "@/owner/store";

type Props = {
  name: string;
  logoUrl?: string;
  size?: number;
};

const ChurchAvatar = ({ name, logoUrl, size = 36 }: Props) => {
  const style = { width: size, height: size };

  if (logoUrl) {
    return (
      <span
        style={style}
        className="flex flex-none items-center justify-center overflow-hidden rounded-full bg-owner-avatar-bg"
      >
        {/* object-contain, not cover: a square logo cropped to a circle
            loses whatever sits in its corners, and a crest's points
            usually reach close to them. */}
        <img src={logoUrl} alt="" className="size-full object-contain p-1" />
      </span>
    );
  }

  return (
    <span
      style={style}
      className="flex flex-none items-center justify-center rounded-full bg-owner-avatar-bg text-secondary font-semibold text-owner-avatar-ink"
    >
      {churchInitials(name)}
    </span>
  );
};

export default ChurchAvatar;
