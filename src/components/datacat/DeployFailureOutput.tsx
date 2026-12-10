import '../../stylesheets/datacat/deploys.css'

interface Props {
  output: string | null
  emptyMessage?: string
}

const DeployFailureOutput = ({ output, emptyMessage }: Props) => {
  if (output === null) {
    return emptyMessage ? <p className="dc-detail-muted">{emptyMessage}</p> : null
  }

  return (
    <div className="dp-failure">
      <p className="dp-failure-label">Output from the job</p>
      <pre className="dp-failure-output">{output}</pre>
    </div>
  )
}

export default DeployFailureOutput
