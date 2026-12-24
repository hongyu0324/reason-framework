// @ts-ignore -- Next.js/type configuration provides side-effect CSS import support.
import '@/styles/narrativeDisplay.css'
import { Alert, Form, message, Steps } from 'antd'

const isBundle = (value: unknown): value is fhir4.Bundle =>
  typeof value === 'object' &&
  value !== null &&
  'resourceType' in value &&
  value.resourceType === 'Bundle'

const isQuestionnaireResponse = (
  value: unknown
): value is fhir4.QuestionnaireResponse =>
  typeof value === 'object' &&
  value !== null &&
  'resourceType' in value &&
  value.resourceType === 'QuestionnaireResponse'

const isQuestionnaire = (
  value: unknown
): value is fhir4.Questionnaire =>
  typeof value === 'object' &&
  value !== null &&
  'resourceType' in value &&
  value.resourceType === 'Questionnaire'

interface ApplyPayload {
  dataPayload?: unknown
  subjectPayload?: string
  cpgEngineEndpointPayload?: string
  contentEndpointPayload?: string
  txEndpointPayload?: string
  dataEndpointPayload?: string
  planDefinition?: fhir4.PlanDefinition
  questionnaire?: fhir4.Questionnaire
  applyVersion?: ApplyVersion
}
import { useEffect, useMemo, useRef, useState } from 'react'
import QuestionnaireRenderer from './QuestionnaireRenderer'
import ApplyButton from './ApplyButton'
import PatientLoadModeSwitcher from './PatientLoadModeSwitcher'
import SelectedPatientPreviewCard from './SelectedPatientPreviewCard'
import EndpointsConfiguration, {
  EndpointsConfig,
  EndpointsConfigurationHandle,
} from './EndpointsConfiguration'
import {
  addPatient,
  makeBundlePatientSummary,
  PatientSummary,
} from 'utils/recentPatientsStore'
import { ResourceIdentifier } from 'utils/fhirContextDeriver'
// @ts-ignore -- Next.js/type configuration provides side-effect CSS import support.
import '@/styles/applyForm.css'
// @ts-ignore -- Next.js/type configuration provides side-effect CSS import support.
import '@/styles/uploadSection.css'
import type { SidePanelView } from '../../page'
import BrowserResolver from '../../resolver/browser'
import {
  ApplyVersion,
  isInstanceLevelApplyEndpoint,
} from 'utils/fhirApplyEndpoint'
import {
  getApplyOutcomeIssues,
  normalizeApplyResponse,
} from 'utils/applyResponse'

interface ApplyFormProps {
  resolver?: BrowserResolver | undefined
  planDefinition: fhir4.PlanDefinition
  contentEndpoint: string | undefined
  setRequestsBundle: React.Dispatch<
    React.SetStateAction<fhir4.Bundle | undefined>
  >
  setContextReference: React.Dispatch<React.SetStateAction<string | undefined>>
  setSidePanelView: React.Dispatch<React.SetStateAction<SidePanelView>>
}

const ApplyForm = ({
  resolver,
  planDefinition,
  setRequestsBundle,
  setContextReference,
  setSidePanelView,
}: ApplyFormProps) => {
  const [dataPayload, setDataPayload] = useState<string | undefined>()
  const [patientSubject, setPatientSubject] = useState<
    ResourceIdentifier | undefined
  >()
  const [dataEndpointPayload, setDataEndpointPayload] = useState<
    string | undefined
  >()
  const [questionnaireResponseServer, setQuestionnaireResponseServer] =
    useState<fhir4.QuestionnaireResponse>()
  const [questionnaire, setQuestionnaire] = useState<
    fhir4.Questionnaire | undefined
  >()
  const [applyResultBundle, setApplyResultBundle] = useState<
    fhir4.Bundle | undefined
  >()
  const [applyRequestJson, setApplyRequestJson] = useState<unknown>()
  const [applyResponseJson, setApplyResponseJson] = useState<unknown>()
  const [applyFailure, setApplyFailure] = useState<string>()
  const [isApplied, setIsApplied] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [currentStep, setCurrentStep] = useState(0)
  const [selectedPatientSummary, setSelectedPatientSummary] = useState<
    PatientSummary | undefined
  >()
  const selectedPatientPreviewRef = useRef<HTMLDivElement | null>(null)
  const endpointsRef = useRef<EndpointsConfigurationHandle>(null)
  const [capturedEndpointsConfig, setCapturedEndpointsConfig] = useState<
    EndpointsConfig | undefined
  >()
  const [messageApi, messageContextHolder] = message.useMessage()
  const applyIssues = useMemo(
    () => (applyResultBundle ? getApplyOutcomeIssues(applyResultBundle) : []),
    [applyResultBundle]
  )
  const hasApplyErrors =
    applyFailure !== undefined ||
    applyIssues.some(
      (issue) => issue.severity === 'error' || issue.severity === 'fatal'
    )

  const clearApplyOutputs = () => {
    setQuestionnaireResponseServer(undefined)
    setQuestionnaire(undefined)
    setApplyResultBundle(undefined)
    setApplyRequestJson(undefined)
    setApplyResponseJson(undefined)
    setApplyFailure(undefined)
    setRequestsBundle(undefined)
  }

  const resetApplyUiState = () => {
    setIsApplying(false)
    setIsApplied(false)
    setCurrentStep(0)
  }

  const resetForm = () => {
    clearApplyOutputs()
    resetApplyUiState()
    setDataPayload(undefined)
    setPatientSubject(undefined)
    setSelectedPatientSummary(undefined)
    setCapturedEndpointsConfig(undefined)
    form.resetFields()
    localStorage.removeItem('applyPayload')
    endpointsRef.current?.reset()
  }

  const isValidEndpointFormat = (endpoint: string) => {
    if (
      !endpoint.startsWith('http://') &&
      !endpoint.startsWith('https://') &&
      !endpoint.startsWith('file://')
    ) {
      messageApi.error(`${endpoint} does not appear to be a valid endpoint`)
      return false
    }
    return true
  }

  useEffect(() => {
    const storedPayload = localStorage.getItem('applyPayload')
    if (storedPayload != null) {
      const payload = JSON.parse(storedPayload)
      const { dataPayload, subjectPayload } = payload
      setDataPayload(
        typeof dataPayload === 'string'
          ? dataPayload
          : dataPayload != null
          ? JSON.stringify(dataPayload)
          : undefined
      )
      const parts =
        typeof subjectPayload === 'string' ? subjectPayload.split('/') : []
      if (parts.length === 2 && parts[0] && parts[1]) {
        setPatientSubject({ resourceType: parts[0], id: parts[1] })
      }
    }
  }, [])

  useEffect(() => {
    localStorage.removeItem('applyPayload')
  }, [planDefinition])

  // TODO: error handling
  const isValidForm = (
    payload: Partial<ApplyPayload>
  ): payload is ApplyPayload => {
    const {
      dataPayload,
      subjectPayload,
      cpgEngineEndpointPayload,
      contentEndpointPayload,
      txEndpointPayload,
    } = payload
    const instanceLevelApply = isInstanceLevelApplyEndpoint(
      cpgEngineEndpointPayload
    )
    if (instanceLevelApply && dataPayload != null) {
      messageApi.error(
        'Instance-level $apply reads patient data from the FHIR Server. Select the patient from FHIR Data Endpoint instead of using a Bundle.'
      )
      return false
    }
    if (dataPayload == undefined && !payload.dataEndpointPayload) {
      if (!instanceLevelApply) {
        messageApi.error(
          'Either context data (FHIR JSON Bundle) or a data endpoint is required'
        )
        return false
      }
    }
    if (dataPayload != null && !isBundle(dataPayload)) {
      messageApi.error('Context data is not a valid FHIR Bundle')
      return false
    }
    if (subjectPayload == undefined) {
      messageApi.error('Subject reference is required')
      return false
    }
    if (cpgEngineEndpointPayload == undefined) {
      messageApi.error('CPG Engine endpoint is required')
      return false
    }
    if (instanceLevelApply) {
      if (!planDefinition.id) {
        messageApi.error(
          'The selected PlanDefinition needs an ID for instance-level $apply.'
        )
        return false
      }
      return isValidEndpointFormat(cpgEngineEndpointPayload)
    }
    if (contentEndpointPayload == undefined) {
      messageApi.error('Content endpoint is required')
      return false
    }
    if (txEndpointPayload == undefined) {
      messageApi.error('Terminology endpoint is required')
      return false
    }
    return (
      isValidEndpointFormat(cpgEngineEndpointPayload) &&
      isValidEndpointFormat(contentEndpointPayload) &&
      isValidEndpointFormat(txEndpointPayload)
    )
  }

  const handlePatientSelect = (
    subject: ResourceIdentifier,
    summary: PatientSummary,
    nextDataPayload?: string
  ) => {
    setDataPayload(nextDataPayload)
    setPatientSubject(subject)
    setSelectedPatientSummary(summary)

    const scrollToPreview = () => {
      selectedPatientPreviewRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    }

    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      window.requestAnimationFrame(scrollToPreview)
      return
    }

    setTimeout(scrollToPreview, 0)
  }
  const handleClearSelectedPatient = () => {
    setDataPayload(undefined)
    setPatientSubject(undefined)
    setSelectedPatientSummary(undefined)
  }
  const parseDataPayload = (payload: string | undefined) => {
    try {
      return payload ? JSON.parse(payload) : undefined
    } catch (error) {
      return undefined
    }
  }

  const getErrorMessage = (error: unknown) => {
    if (error instanceof Error && error.message.length > 0) {
      return error.message
    }

    if (typeof error === 'string' && error.length > 0) {
      return error
    }

    return 'Server error: Unable to run $apply'
  }

  const getResponseMessage = (json: unknown) => {
    if (
      json != null &&
      typeof json === 'object' &&
      'message' in json &&
      typeof json.message === 'string' &&
      json.message.length > 0
    ) {
      return json.message
    }

    return undefined
  }

  const handleApply = async (
    payload: Partial<ApplyPayload>,
    options?: { fromQuestionnaire?: boolean }
  ) => {
    if (isApplying) {
      return
    }

    if (isValidForm(payload)) {
      setIsApplying(true)
      try {
        const response = await fetch(`/api/apply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...payload, includeRequestDetails: true }),
        })
        const json = await response.json()

        const hasDetails =
          json != null &&
          typeof json === 'object' &&
          'request' in json &&
          'response' in json
        if (!response.ok) {
          const errorMessage =
            getResponseMessage(json) ??
            `Server error: Unable to run $apply (HTTP ${response.status})`
          if (!hasDetails) throw new Error(errorMessage)
          clearApplyOutputs()
          setApplyRequestJson(json.request)
          setApplyResponseJson(json.response)
          setApplyFailure(errorMessage)
          setIsApplied(false)
          setContextReference(payload.subjectPayload)
          setCurrentStep(2)
          return
        }
        if (!hasDetails) {
          throw new Error('Apply response is missing request details.')
        }

        let bundle: fhir4.Bundle
        try {
          bundle = normalizeApplyResponse(json.response, planDefinition)
        } catch (error) {
          clearApplyOutputs()
          setApplyRequestJson(json.request)
          setApplyResponseJson(json.response)
          setApplyFailure(getErrorMessage(error))
          setIsApplied(false)
          setContextReference(payload.subjectPayload)
          setCurrentStep(2)
          return
        }
        const hasErrors = getApplyOutcomeIssues(bundle).some(
          (issue) => issue.severity === 'error' || issue.severity === 'fatal'
        )

        setApplyResultBundle(bundle)
        setApplyRequestJson(json.request)
        setApplyResponseJson(json.response)
        setApplyFailure(undefined)
        setRequestsBundle(hasErrors ? undefined : bundle)
        setQuestionnaireResponseServer(undefined)
        setQuestionnaire(undefined)
        // Find QuestionnaireResponse
        const questionnaireResponseEntry = bundle.entry?.find(
          (e: any) => e.resource?.resourceType === 'QuestionnaireResponse'
        )?.resource
        let skipQuestionnaire = true
        if (
          !hasErrors &&
          isQuestionnaireResponse(questionnaireResponseEntry)
        ) {
          setQuestionnaireResponseServer(questionnaireResponseEntry)
          // Find Questionnaire
          const questionnaire =
            questionnaireResponseEntry?.contained?.find((resource) =>
              isQuestionnaire(resource)
            ) ??
            bundle.entry?.find((e: any) => isQuestionnaire(e.resource))
              ?.resource
          if (isQuestionnaire(questionnaire)) {
            setQuestionnaire(questionnaire)
            skipQuestionnaire = false
          }
        }
        setIsApplied(!hasErrors)
        setContextReference(payload.subjectPayload)
        setCurrentStep(
          hasErrors || options?.fromQuestionnaire
            ? 2
            : !skipQuestionnaire
            ? 1
            : 2
        )
      } catch (error) {
        clearApplyOutputs()
        const errorMsg = getErrorMessage(error)
        messageApi.error(errorMsg)
        console.error(errorMsg, error)
        setIsApplied(false)
      } finally {
        setIsApplying(false)
      }
    }
  }

  const handleSubmit = async () => {
    if (isApplying) {
      return
    }

    setIsApplied(false)
    const dataPayloadParsed = parseDataPayload(dataPayload)
    const endpointsConfig = endpointsRef.current?.getConfig()
    setCapturedEndpointsConfig(endpointsConfig)
    const subjectPayload = patientSubject
      ? `${patientSubject.resourceType}/${patientSubject.id}`
      : undefined
    const payload = {
      dataPayload: dataPayloadParsed,
      subjectPayload,
      cpgEngineEndpointPayload: endpointsConfig?.cpgEngineEndpoint.trim(),
      applyVersion: endpointsConfig?.applyVersion,
      contentEndpointPayload: endpointsConfig?.contentEndpoint.trim(),
      txEndpointPayload: endpointsConfig?.txEndpoint.trim(),
      dataEndpointPayload: endpointsConfig?.dataEndpoint.trim(),
      planDefinition,
    }
    localStorage.setItem(
      'applyPayload',
      JSON.stringify({ dataPayload, subjectPayload })
    )

    // Track bundle-mode submission in recent patients
    if (payload.dataPayload && patientSubject) {
      try {
        const bundle = payload.dataPayload as fhir4.Bundle
        const patientId = patientSubject.id
        const patientResource = bundle.entry
          ?.map((e) => e.resource)
          .find(
            (r): r is fhir4.Patient =>
              r?.resourceType === 'Patient' && r.id === patientId
          )
        const summary = makeBundlePatientSummary(
          bundle,
          patientResource,
          dataPayload,
          { patientId }
        )
        addPatient(summary)
        setSelectedPatientSummary(summary)
      } catch {
        // Non-fatal — store write is best-effort
      }
    }

    await handleApply(payload)
  }

  const handleQuestionnaireSubmit = async (
    questionnaireResponse: fhir4.QuestionnaireResponse
  ) => {
    setIsApplied(false)
    const dataPayloadParsed = parseDataPayload(dataPayload)
    // Use the existing bundle when available; fall back to a minimal collection
    // bundle when only a data endpoint was configured (endpoint-only mode).
    const baseBundle: fhir4.Bundle = isBundle(dataPayloadParsed)
      ? dataPayloadParsed
      : { resourceType: 'Bundle', type: 'collection', entry: [] }

    const entriesWithoutQuestionnaireArtifacts = (
      baseBundle.entry ?? []
    ).filter(
      (entry) =>
        entry.resource?.resourceType !== 'QuestionnaireResponse' &&
        entry.resource?.resourceType !== 'Questionnaire'
    )

    const dataWithQr = {
      ...baseBundle,
      entry: [
        ...entriesWithoutQuestionnaireArtifacts,
        ...(questionnaire != null
          ? [
              {
                fullUrl: questionnaire.url,
                resource: questionnaire,
              },
            ]
          : []),
        {
          fullUrl:
            'http://example.org/QuestionnaireResponse/questionnaireResponseTemp',
          resource: questionnaireResponse,
        },
      ],
    }

    // Update dataPayload state so subsequent edits build on this QuestionnaireResponse
    setDataPayload(JSON.stringify(dataWithQr))

    const payload: Partial<ApplyPayload> = {
      dataPayload: dataWithQr,
      subjectPayload: patientSubject
        ? `${patientSubject.resourceType}/${patientSubject.id}`
        : undefined,
      cpgEngineEndpointPayload:
        capturedEndpointsConfig?.cpgEngineEndpoint.trim(),
      applyVersion: capturedEndpointsConfig?.applyVersion,
      contentEndpointPayload: capturedEndpointsConfig?.contentEndpoint.trim(),
      txEndpointPayload: capturedEndpointsConfig?.txEndpoint.trim(),
      dataEndpointPayload: capturedEndpointsConfig?.dataEndpoint.trim(),
      planDefinition,
      questionnaire,
    }
    await handleApply(payload, { fromQuestionnaire: true })
  }

  const [form] = Form.useForm()

  const renderStepContent = () => {
    if (currentStep === 0) {
      return (
        <Form
          onFinish={handleSubmit}
          form={form}
          className="form apply-form"
          autoComplete="off"
        >
          <Form.Item className="form-item">
            <EndpointsConfiguration
              ref={endpointsRef}
              onDataEndpointChange={setDataEndpointPayload}
            />
          </Form.Item>
          <Form.Item className="form-item">
            <div>
              <h2 className="form-title">Patient Context</h2>
              <p className="form-description">
                Upload a patient context file or search for a patient
              </p>
            </div>
            <PatientLoadModeSwitcher
              resolver={resolver}
              dataEndpointUrl={dataEndpointPayload}
              onPatientSelect={handlePatientSelect}
            />

            <div ref={selectedPatientPreviewRef}>
              <SelectedPatientPreviewCard
                subject={patientSubject}
                dataPayload={dataPayload}
                selectedPatient={selectedPatientSummary}
                onClear={handleClearSelectedPatient}
              />
            </div>
          </Form.Item>

          <Form.Item className="button-group">
            <button
              type="button"
              className="button button-secondary"
              onClick={resetForm}
              disabled={isApplying}
            >
              Reset
            </button>
            <ApplyButton isApplying={isApplying} label="Apply" type="submit" />
          </Form.Item>
        </Form>
      )
    }

    if (currentStep === 1) {
      return (
        <QuestionnaireRenderer
          questionnaireResponseServer={questionnaireResponseServer}
          onSubmitQuestionnaire={handleQuestionnaireSubmit}
          questionnaire={questionnaire}
          setCurrentStep={setCurrentStep}
          isApplying={isApplying}
        />
      )
    }

    return (
      <>
        <Alert
          className={hasApplyErrors ? undefined : 'success-alert'}
          message={hasApplyErrors ? 'Apply failed' : 'Applied!'}
          description={
            applyFailure ??
            (hasApplyErrors
              ? 'The engine reported an error. The response may be incomplete and is not shown as an applied flow.'
              : 'Return to steps 1 or 2 or clear current patient context to return to plan definition')
          }
          type={hasApplyErrors ? 'error' : 'success'}
          showIcon
          action={
            <div
              style={{
                display: 'flex',
                gap: '0.5rem',
                flexDirection: 'column',
              }}
            >
              <button
                className="button"
                type="button"
                onClick={() => {
                  setContextReference(undefined)
                  setSidePanelView(undefined)
                }}
              >
                Return to Plan Definition
              </button>
              <button
                className="button-secondary button"
                type="button"
                onClick={() => setCurrentStep(0)}
              >
                Edit Context
              </button>
              {questionnaire && questionnaireResponseServer && (
                <button
                  className="button-secondary button"
                  type="button"
                  onClick={() => setCurrentStep(1)}
                >
                  Edit Questionnaire Response
                </button>
              )}
            </div>
          }
        />
        <section
          className="apply-result"
          aria-labelledby="apply-result-title"
          data-testid="apply-result"
        >
          <h2 id="apply-result-title">Apply Results</h2>
          {applyIssues.length > 0 && (
            <Alert
              type={hasApplyErrors ? 'error' : 'warning'}
              showIcon
              message="Engine diagnostics"
              description={
                <ul>
                  {applyIssues.map((issue, index) => (
                    <li key={index}>
                      {issue.severity}:{' '}
                      {issue.diagnostics ?? issue.details?.text ?? issue.code}
                    </li>
                  ))}
                </ul>
              }
            />
          )}
          {applyResultBundle?.entry?.some((entry) => entry.resource) ? (
            <ul className="apply-result-resource-list">
              {applyResultBundle.entry.map((entry, index) => {
                const resource = entry.resource
                if (!resource) return null
                const status =
                  'status' in resource && typeof resource.status === 'string'
                    ? resource.status
                    : undefined

                return (
                  <li
                    className="apply-result-resource"
                    key={`${resource.resourceType}-${resource.id ?? index}`}
                  >
                    <div className="apply-result-resource-heading">
                      <strong>
                        {resource.resourceType}
                        {resource.id ? `/${resource.id}` : ''}
                      </strong>
                      {status && <span>Status: {status}</span>}
                    </div>
                    {resource.resourceType === 'RequestGroup' &&
                      resource.action?.length && (
                        <ul className="apply-result-action-list">
                          {resource.action.map((action, actionIndex) => (
                            <li key={action.id ?? actionIndex}>
                              {action.title ??
                                action.description ??
                                `Action ${actionIndex + 1}`}
                              {action.title && action.description && (
                                <p>{action.description}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p>No normalized FHIR resources to display.</p>
          )}
          {applyRequestJson !== undefined && (
            <details className="apply-result-json">
              <summary>Request JSON</summary>
              <pre data-testid="apply-request-json">
                {JSON.stringify(applyRequestJson, null, 2)}
              </pre>
            </details>
          )}
          {applyResponseJson !== undefined && (
            <details className="apply-result-json">
              <summary>Response JSON</summary>
              <pre data-testid="apply-response-json">
                {JSON.stringify(applyResponseJson, null, 2)}
              </pre>
            </details>
          )}
        </section>
      </>
    )
  }

  return (
    <div className="apply-section">
      {messageContextHolder}
      <Steps
        onChange={(step) => {
          if (isApplying) {
            return
          }
          if (step === 2) {
            return
          }
          setCurrentStep(step)
        }}
        current={currentStep}
        items={[
          { title: 'Context', disabled: isApplying },
          { title: 'Questionnaire', disabled: isApplying || !isApplied },
          {
            title: hasApplyErrors ? 'Apply failed' : 'Applied',
            disabled: true,
          },
        ]}
        className="apply-steps"
      />
      {renderStepContent()}
    </div>
  )
}

export default ApplyForm
