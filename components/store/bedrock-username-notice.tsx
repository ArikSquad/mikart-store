import { DISCORD_INVITE_URL } from "@/lib/constants";

type BedrockUsernameNoticeProps = {
  id: string;
};

export function BedrockUsernameNotice({ id }: BedrockUsernameNoticeProps) {
  return (
    <p id={id} role="status" className="mt-2 text-sm text-[#d9dce6]">
      Are you a Bedrock player? This webstore currently does not support Bedrock purchases. To make
      a payment, please{" "}
      <a
        href={DISCORD_INVITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-bold text-cyan-pop underline underline-offset-2"
      >
        join our Discord
      </a>{" "}
      and contact an administrator.
    </p>
  );
}
