export default function Card({ title, description, headingLevel = 2, className = '', children }) {
  const Heading = `h${headingLevel}`;
  return (
    <section className={`card ${className}`.trim()}>
      {title ? <Heading className="card-title">{title}</Heading> : null}
      {description ? <p className="card-description">{description}</p> : null}
      {children}
    </section>
  );
}
