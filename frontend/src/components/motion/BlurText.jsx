export default function BlurText({ text, as: Tag = 'h1', className = '' }) {
  return <Tag className={className}>{text}</Tag>;
}
