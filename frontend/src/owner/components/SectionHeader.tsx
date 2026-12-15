/*
  The mono, uppercase, letter-spaced label every owner screen groups content
  under — "NEEDS ATTENTION 2", "CHURCH WHATSAPP", a day group on O7. The
  count sits beside the label in a fainter colour and carries no tracking of
  its own, matching the design's `.h2` / `.cnt` pair.
*/

type Props = {
  label: string;
  count?: number;
  description?: string;
};

const SectionHeader = ({ label, count, description }: Props) => (
  <div>
    <h2 className="owner-section-label">
      {label}
      {count !== undefined ? <span className="ml-2 tracking-normal text-owner-ink-4">{count}</span> : null}
    </h2>
    {description ? <p className="mt-1 text-owner-ink-3 text-secondary">{description}</p> : null}
  </div>
);

export default SectionHeader;
