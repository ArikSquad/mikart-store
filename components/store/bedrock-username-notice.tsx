export function BedrockUsernameNotice({ id }: { id: string }) {
  return (
    <p id={id} role="status" className="mt-2 text-sm text-[#d9dce6]">
      Are you a Bedrock player? This webstore currently does not support Bedrock purchases. To make
      a payment, please{" "}
      <a
        href="https://discord.gg/SuXGbq24wA"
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
