'use client'

import { Collapse, Input } from 'antd'
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { ApplyVersion } from 'utils/fhirApplyEndpoint'

const STORAGE_KEY = 'endpointsConfig'

const DEFAULTS = {
  cpgEngineEndpoint: 'http://localhost:8080/fhir/PlanDefinition/$r5.apply',
  contentEndpoint: 'http://localhost:8080/fhir',
  txEndpoint: 'http://localhost:8080/fhir',
  dataEndpoint: 'http://localhost:8080/fhir',
  applyVersion: 'R4' as ApplyVersion,
}

export interface EndpointsConfig {
  cpgEngineEndpoint: string
  contentEndpoint: string
  txEndpoint: string
  dataEndpoint: string
  applyVersion: ApplyVersion
}

export interface EndpointsConfigurationHandle {
  reset: () => void
  getConfig: () => EndpointsConfig
}

interface EndpointsConfigurationProps {
  onDataEndpointChange: (val: string) => void
}

function loadFromStorage(): EndpointsConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const saved = JSON.parse(raw)
      const inferredVersion =
        typeof saved.cpgEngineEndpoint === 'string' &&
        /\/PlanDefinition\/(?:\{id\}|%7Bid%7D)\/\$r5\.apply(?:[?#]|$)/i.test(
          saved.cpgEngineEndpoint
        )
          ? 'R5'
          : 'R4'
      return {
        ...DEFAULTS,
        ...saved,
        applyVersion:
          saved.applyVersion === 'R4' || saved.applyVersion === 'R5'
            ? saved.applyVersion
            : inferredVersion,
      }
    }
  } catch {
    // ignore parse errors
  }
  return { ...DEFAULTS }
}

// TODO(fhir-terminology-server-auth): extend endpointsConfig with auth credentials here
function persistConfig(config: EndpointsConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
}

function isConfigComplete(config: EndpointsConfig) {
  return [
    config.cpgEngineEndpoint,
    config.contentEndpoint,
    config.txEndpoint,
    config.dataEndpoint,
  ].every((value) => value.trim().length > 0)
}

const EndpointsConfiguration = forwardRef<
  EndpointsConfigurationHandle,
  EndpointsConfigurationProps
>(function EndpointsConfiguration({ onDataEndpointChange }, ref) {
  const [config, setConfig] = useState<EndpointsConfig>(loadFromStorage)
  const [activeKey, setActiveKey] = useState<string[]>(() =>
    isConfigComplete(loadFromStorage()) ? [] : ['endpoints']
  )

  // Notify parent of initial data endpoint value (may come from localStorage)
  useEffect(() => {
    onDataEndpointChange(config.dataEndpoint)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useImperativeHandle(ref, () => ({
    reset() {
      localStorage.removeItem(STORAGE_KEY)
      const fresh = { ...DEFAULTS }
      setConfig(fresh)
      onDataEndpointChange(fresh.dataEndpoint)
    },
    getConfig() {
      return config
    },
  }))

  function updateField<
    K extends keyof EndpointsConfig
  >(field: K, value: EndpointsConfig[K]) {
    const next = { ...config, [field]: value }
    setConfig(next)
    persistConfig(next)
    if (field === 'dataEndpoint') onDataEndpointChange(value)
  }

  const collapseItems = [
    {
      key: 'endpoints',
      label: (
        <div>
          <span className="endpoints-config-title">
            FHIR Endpoints Configuration
          </span>
        </div>
      ),
      children: (
        <div className="endpoints-config-fields">
          <div className="endpoints-config-field">
            <h3 className="form-title">Data Endpoint</h3>
            <p className="form-description">
              FHIR server used as the <code>dataEndpoint</code> for{' '}
              <code>$apply</code>. Used to search for patients and to supply
              clinical data to the CPG engine.
            </p>
            <Input
              placeholder="http://localhost:8080/fhir"
              value={config.dataEndpoint}
              onChange={(e) => updateField('dataEndpoint', e.target.value)}
            />
          </div>

          <div className="endpoints-config-field">
            <label htmlFor="apply-version" className="form-title">
              Apply Version
            </label>
            <p className="form-description">
              For instance-level endpoints, R4 uses $apply and R5 uses the
              server&apos;s $r5.apply operation. Type-level and custom operation
              endpoints are not changed.
            </p>
            <select
              id="apply-version"
              value={config.applyVersion}
              onChange={(e) =>
                updateField(
                  'applyVersion',
                  e.target.value === 'R5' ? 'R5' : 'R4'
                )
              }
            >
              <option value="R4">R4</option>
              <option value="R5">R5</option>
            </select>
          </div>

          <div className="endpoints-config-field">
            <h3 className="form-title">CPG Engine Endpoint</h3>
            <p className="form-description">
              Use {'{id}'} in the PlanDefinition instance-level $apply path to
              insert the selected PlanDefinition ID. The selected version
              determines the operation name.
            </p>
            <Input
              placeholder="http://localhost:8080/fhir/PlanDefinition/{id}/$apply"
              value={config.cpgEngineEndpoint}
              onChange={(e) => updateField('cpgEngineEndpoint', e.target.value)}
            />
          </div>

          <div className="endpoints-config-field">
            <h3 className="form-title">Content Endpoint</h3>
            <p className="form-description">
              FHIR server for content resources
            </p>
            <Input
              placeholder="http://localhost:8080/fhir"
              value={config.contentEndpoint}
              onChange={(e) => updateField('contentEndpoint', e.target.value)}
            />
          </div>

          <div className="endpoints-config-field">
            <h3 className="form-title">Terminology Endpoint</h3>
            <p className="form-description">
              FHIR terminology server for value set expansion and code
              validation
            </p>
            <Input
              placeholder="http://localhost:8080/fhir"
              value={config.txEndpoint}
              onChange={(e) => updateField('txEndpoint', e.target.value)}
            />
          </div>
        </div>
      ),
    },
  ]

  return (
    <Collapse
      activeKey={activeKey}
      onChange={(keys) => setActiveKey(keys as string[])}
      items={collapseItems}
      className="endpoints-config-collapse"
    />
  )
})

export default EndpointsConfiguration
