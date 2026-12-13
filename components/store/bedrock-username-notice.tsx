export function BedrockUsernameNotice({ id }: { id: string }) {
  return (
    <p id={id} role="status" className="mt-2 text-sm text-[#d9dce6]">
      Are you a bedrock player? If so,{" "}
      <a
        href="https://discord.gg/SuXGbq24wA"
        target="_blank"
        rel="noopener noreferrer"
        className="font-bold text-cyan-pop underline underline-offset-2"
      >
        join our Discord
      </a>{" "}
      and contact administration to continue with any payments, this webstore does not support
      bedrock players on the moment.
    </p>
  );
}
