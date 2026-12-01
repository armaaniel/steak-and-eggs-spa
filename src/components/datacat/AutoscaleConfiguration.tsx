import AutoscaleSection from './AutoscaleSection'
import { AUTOSCALE_CONFIGS, type AutoscaleSetting } from './autoscaleConfigs'
import '../../stylesheets/datacat/autoscale.css'

interface Props {
  runId: string
}

const AutoscaleConfiguration = ({ runId }: Props) => {
  const index = AUTOSCALE_CONFIGS.findIndex((config) => config.runId === runId)

  if (index === -1) {
    return null
  }

  const previous = index > 0 ? AUTOSCALE_CONFIGS[index - 1].settings : null

  function isChanged(setting: AutoscaleSetting) {
    if (previous === null) {
      return false
    }

    return previous.find((earlier) => earlier.name === setting.name)?.value !== setting.value
  }

  function renderSetting(setting: AutoscaleSetting) {
    const changed = isChanged(setting)

    return (
      <div key={setting.name} className={`as-config-row ${changed ? 'changed' : ''}`}>
        <dt>{setting.name}</dt>
        <dd>{setting.value}</dd>
      </div>
    )
  }

  return (
    <AutoscaleSection title="Configuration" className="as-section-top">
      {previous !== null && <p className="as-config-note">Highlighted settings changed since run {index}.</p>}
      <dl className="as-config">{AUTOSCALE_CONFIGS[index].settings.map(renderSetting)}</dl>
    </AutoscaleSection>
  )
}

export default AutoscaleConfiguration
