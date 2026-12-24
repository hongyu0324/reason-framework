import { useState, useRef, useEffect } from 'react'
import {
  Form,
  message,
  Upload,
  Select,
  Radio,
  Input,
  Spin,
  RadioChangeEvent,
  UploadProps,
} from 'antd'
import { InboxOutlined, LoadingOutlined } from '@ant-design/icons'
import type { RcFile, UploadFile } from 'antd/es/upload'
import Link from 'next/link'
import { debounce } from 'lodash'
import { formatTitle, is, notEmpty, resolveCanonical } from '../helpers'
import BrowserResolver from '../resolver/browser'
import {
  extractBundlesFromResolver,
  indexPackageBundles,
} from 'utils/packageBundleExtractor'
import { clearAll } from 'utils/recentPatientsStore'
import { clearPackage, savePackage } from 'utils/packageStorage'
import { fetchPlanDefinitionsFromFhirServer } from 'utils/fhirServerPlanDefinitions'
// @ts-ignore: Next.js provides the global declaration for CSS side-effect imports
import '@/styles/uploadSection.css'

const CPG_PATHWAY_DEF =
  'http://hl7.org/fhir/uv/cpg/StructureDefinition/cpg-pathwaydefinition'
const CPG_STRATEGY_DEF =
  'http://hl7.org/fhir/uv/cpg/StructureDefinition/cpg-strategydefinition'
const CPG_RECOMMENDATION_DEF =
  'http://hl7.org/fhir/uv/cpg/StructureDefinition/cpg-recommendationdefinition'
const SORTED_CPG_PLAN_TYPES = [
  'CPG Pathway',
  'CPG Strategy',
  'CPG Recommendation',
  'Plan Definition',
]

export interface UploadSectionProps {
  setResolver: React.Dispatch<React.SetStateAction<BrowserResolver | undefined>>
  setPlanDefinition: React.Dispatch<
    React.SetStateAction<fhir4.PlanDefinition | undefined>
  >
  resolver: BrowserResolver | undefined
  packageTypePayload: string
  setPackageTypePayload: React.Dispatch<React.SetStateAction<string>>
  endpointPayload: string | undefined
  setEndpointPayload: React.Dispatch<React.SetStateAction<string | undefined>>
  fileList: UploadFile<any>[]
  setFileList: React.Dispatch<React.SetStateAction<UploadFile<any>[]>>
  planDefinitionSelectionOptions: PlanDefinitionSelectionOption[] | undefined
  setPlanDefinitionSelectionOptions: React.Dispatch<
    React.SetStateAction<PlanDefinitionSelectionOption[] | undefined>
  >
  planDefinitionPayload: string | undefined
  setPlanDefinitionPayload: React.Dispatch<
    React.SetStateAction<string | undefined>
  >
  setShowUploadPage: React.Dispatch<React.SetStateAction<boolean>>
}

type PlanType = typeof SORTED_CPG_PLAN_TYPES[number]

export interface PlanDefinitionSelectionOption {
  planDefinition: fhir4.PlanDefinition
  label: string | undefined
  type: PlanType
  value: string
}

const getPlanOptionType = (planDefinition: fhir4.PlanDefinition): PlanType => {
  const { meta } = planDefinition
  if (meta?.profile?.includes(CPG_PATHWAY_DEF)) return 'CPG Pathway'
  if (meta?.profile?.includes(CPG_STRATEGY_DEF)) return 'CPG Strategy'
  if (meta?.profile?.includes(CPG_RECOMMENDATION_DEF))
    return 'CPG Recommendation'
  return 'Plan Definition'
}

const formatPlanOptions = (plans: fhir4.PlanDefinition[]) =>
  plans
    .map((plan) => ({
      planDefinition: plan,
      type: getPlanOptionType(plan),
      label: formatTitle(plan),
      value: plan.url ?? `PlanDefinition/${plan.id ?? ''}`,
    }))
    .sort(
      (a, b) =>
        SORTED_CPG_PLAN_TYPES.indexOf(a.type) -
          SORTED_CPG_PLAN_TYPES.indexOf(b.type) ||
        a.label?.localeCompare(b.label ?? '') ||
        0
    )

const UploadSection = (uploadSectionProps: UploadSectionProps) => {
  const {
    setResolver,
    setPlanDefinition,
    resolver,
    packageTypePayload,
    setPackageTypePayload,
    endpointPayload,
    setEndpointPayload,
    fileList,
    setFileList,
    planDefinitionSelectionOptions,
    setPlanDefinitionSelectionOptions,
    planDefinitionPayload,
    setPlanDefinitionPayload,
    setShowUploadPage,
  } = uploadSectionProps

  const [loadingEndpoint, setLoadingEndpoint] = useState(false)
  const [uploaded, setUploaded] = useState<RcFile | Blob | undefined>()
  const [form] = Form.useForm()
  const uploadGeneration = useRef(0)
  const endpointGeneration = useRef(0)

  useEffect(() => {
    if (resolver) {
      const plans = Array.from(
        new Set([
          ...Object.values(resolver.resourcesByCanonical),
          ...Object.values(resolver.resourcesByReference),
        ])
      ).filter(is.PlanDefinition)
      setPlanDefinitionSelectionOptions(formatPlanOptions(plans))
    }
  }, [resolver, setPlanDefinitionSelectionOptions])

  /**
   * Reference to debounced function with delayed execution:
   * The function validates endpoint protocol (http/https) and fetches if valid; returns error if not
   * Called on endpoint input change (handleInputChange()) such that endpoint is used to fetch or return error message 2000ms after user stops typing.
   */
  const handleEndpointInput = useRef(
    debounce(async (value: string, sourceType: string, generation: number) => {
      if (!value.startsWith('https://') && !value.startsWith('http://')) {
        if (value !== '') message.error('Not a valid URL')
        if (generation === endpointGeneration.current) setLoadingEndpoint(false)
        return
      }

      try {
        if (sourceType === 'rest') {
          const response = await fetch(
            `/api/fhir-package?url=${encodeURIComponent(value)}`
          )
          if (response.status === 200) {
            const blob = await response.blob()
            if (generation !== endpointGeneration.current) return
            setUploaded(blob)
            await handleUploadFile(blob)
          } else {
            if (generation !== endpointGeneration.current) return
            const json = await response.json()
            message.error(json.message)
          }
        } else {
          const { resolver: serverResolver, planDefinitions } =
            await fetchPlanDefinitionsFromFhirServer(value)
          if (generation !== endpointGeneration.current) return
          setResolver(serverResolver)
          setPlanDefinition(undefined)
          setPlanDefinitionSelectionOptions(formatPlanOptions(planDefinitions))
          clearAll()
          if (planDefinitions.length === 0) {
            message.error('FHIR server did not return any PlanDefinitions.')
          } else {
            message.success(
              `Loaded ${planDefinitions.length} PlanDefinition${
                planDefinitions.length === 1 ? '' : 's'
              } from the FHIR server`
            )
          }
        }
      } catch (error) {
        if (generation !== endpointGeneration.current) return
        console.error('Unable to load content from endpoint:', error)
        message.error(
          error instanceof Error
            ? error.message
            : 'Unable to load content from endpoint.'
        )
      } finally {
        if (generation === endpointGeneration.current) setLoadingEndpoint(false)
      }
    }, 2000)
  ).current

  const handleEndpointChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const generation = ++endpointGeneration.current
    setLoadingEndpoint(true)
    setEndpointPayload(e.target.value)
    handleEndpointInput(e.target.value, packageTypePayload, generation)
  }

  const resetLocalStorage = () => {
    uploadGeneration.current++
    localStorage.removeItem('resolver')
    localStorage.removeItem('planDefinition')
    localStorage.removeItem('selectedPlanCanonical')
    localStorage.removeItem('applyPayload')
    clearPackage().catch((error) => {
      console.error('Unable to clear saved package:', error)
      message.error('Unable to clear the saved package from browser storage.')
    })
  }

  const resetForm = () => {
    endpointGeneration.current++
    handleEndpointInput.cancel()
    setFileList([])
    setUploaded(undefined)
    setPlanDefinitionSelectionOptions(undefined)
    setPlanDefinitionPayload(undefined)
    setEndpointPayload(undefined)
    form.resetFields()
    resetLocalStorage()
    clearAll()
  }

  const handlePackageTypeChange = (e: RadioChangeEvent) => {
    setPackageTypePayload(e.target.value)
    resetForm()
  }

  const handlePlanSelectionChange = (value: string) => {
    setPlanDefinitionPayload(value)
  }

  const handleSubmit = (e: Event) => {
    if (resolver != null) {
      const plan =
        resolveCanonical(planDefinitionPayload, resolver) ??
        resolver.resolveReference(planDefinitionPayload)
      if (is.PlanDefinition(plan)) {
        try {
          if (planDefinitionPayload) {
            localStorage.setItem('selectedPlanCanonical', planDefinitionPayload)
          }
        } catch (error) {
          console.error('Unable to save selected plan:', error)
          message.warning(
            'The selected plan will not be restored after reload.'
          )
        }
        setPlanDefinition(plan)
        setShowUploadPage(false)
      }
    }
  }

  const handleUploadFile = async (rawData: RcFile | Blob) => {
    if (rawData != null) {
      const generation = ++uploadGeneration.current
      let resolver = new BrowserResolver()
      resolver
        .decompress(rawData)
        .then(async (decompressed) => {
          if (generation !== uploadGeneration.current) return
          if (decompressed instanceof Error) {
            message.error(
              'Unable to process compressed data. Ensure that the data is a FHIR Implementation Guide Package ending in .tgz'
            )
          } else if (decompressed instanceof BrowserResolver) {
            const { resourcesByCanonical } = resolver
            const plans = Object.keys(resourcesByCanonical)
              .map((k: string) => {
                const resource = resourcesByCanonical[k]
                if (is.PlanDefinition(resource)) {
                  return resource
                }
              })
              .filter(notEmpty)
            if (plans?.length > 0) {
              setPlanDefinitionSelectionOptions(formatPlanOptions(plans))
              resetLocalStorage()
              const activeGeneration = uploadGeneration.current
              clearAll()
              setPlanDefinition(undefined)
              setResolver(decompressed)

              const bundles = extractBundlesFromResolver(decompressed)
              const indexedCount = indexPackageBundles(bundles)

              try {
                await savePackage(rawData)
                if (activeGeneration !== uploadGeneration.current) return
                const bundleText = indexedCount
                  ? ` and indexed ${indexedCount} test bundle${
                      indexedCount === 1 ? '' : 's'
                    }`
                  : ''
                message.success(`Saved content to browser storage${bundleText}`)
              } catch (e) {
                console.error('Unable to save package:', e)
                message.warning(
                  'Unable to save content to browser storage. Content can be reviewed but will not be saved between sessions.'
                )
              }
            } else {
              message.error(
                'Unable to find plan definitions. Please load content with at least one plan definition'
              )
            }
          } else {
            message.error('Unable to process the FHIR package.')
          }
        })
        .catch((error) => {
          console.error('Unable to process the FHIR package:', error)
          message.error('Unable to process the FHIR package.')
        })
    } else {
      message.error(
        'Please upload a compressed FHIR Implementation Guide Package ending in .tgz'
      )
    }
  }

  const beforeFileUpload = (file: RcFile) => {
    const isTar =
      file.name.toLowerCase().endsWith('.tgz') ||
      file.type === 'application/gzip' ||
      file.type === 'application/x-gzip'
    if (isTar && uploaded == null) {
      setUploaded(file)
      setFileList([file])
      handleUploadFile(file)
      return false
    } else {
      if (uploaded != null) {
        message.error('May only upload one compressed package')
      } else if (!isTar) {
        message.error('File must be a tarball ending in .tgz')
      }
      return Upload.LIST_IGNORE
    }
  }

  const handleFileUploadChange = (info: any) => {
    const { status, originFileObj } = info.file
    const { fileList } = info
    if (status === 'removed') {
      resetLocalStorage()
      clearAll()
    } else if (fileList.length > 1) {
      message.error('May only upload one compressed file')
    } else if (status === 'done') {
      handleUploadFile(originFileObj)
    }
  }

  const uploadProps: UploadProps = {
    name: 'file',
    multiple: false,
    accept: '.tgz,application/gzip,application/x-gzip',
    beforeUpload: beforeFileUpload,
    onChange: handleFileUploadChange,
    onRemove: resetForm,
    maxCount: 1,
  }

  const { Dragger } = Upload
  let uploadFormItem
  if (packageTypePayload === 'file') {
    uploadFormItem = (
      <Form.Item className="form-item upload">
        <h1 className="form-title">Upload package</h1>
        <p className="form-description">
          Add an r4 FHIR implementation guide package. Use the generated{' '}
          <span>
            <Link
              href="https://confluence.hl7.org/display/FHIR/IG+Publisher+Documentation#IGPublisherDocumentation-Summary"
              target="_blank"
            >
              ImplementationGuide/output/package.r4.tgz
            </Link>
          </span>{' '}
          file.
        </p>
        <Dragger
          {...uploadProps}
          className={`form-item ${fileList.length ? 'hidden' : ''}`}
          fileList={fileList}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">
            Click or drag files to this area to upload
          </p>
          <p className="ant-upload-hint">Provide one tarball ending in .tgz</p>
        </Dragger>
      </Form.Item>
    )
  } else {
    uploadFormItem = (
      <Form.Item className="form-item upload">
        <h1 className="form-title">
          {packageTypePayload === 'rest'
            ? 'Set content endpoint'
            : 'Set FHIR server endpoint'}
        </h1>
        <p className="form-description">
          {packageTypePayload === 'rest'
            ? 'Specify the URL of an r4 FHIR implementation guide package.'
            : 'Specify the base URL of a FHIR server to search for PlanDefinitions.'}
        </p>
        <div className="endpoint-input-wrapper">
          <Input
            placeholder={
              packageTypePayload === 'rest'
                ? 'https://packages.simplifier.net/hl7.fhir.uv.cpg/2.0.0'
                : 'https://example.org/fhir'
            }
            onChange={handleEndpointChange}
            value={endpointPayload}
          />
          {loadingEndpoint && (
            <Spin indicator={<LoadingOutlined spin />} className="load-icon" />
          )}
        </div>
      </Form.Item>
    )
  }

  const { Option } = Select
  return (
    <>
      <Form
        onFinish={handleSubmit}
        form={form}
        className="form"
        autoComplete="off"
        style={{ marginTop: '2rem' }}
      >
        <Form.Item className="form-item">
          <h1 className="form-title">Select FHIR package type</h1>
          <p className="form-description">
            Choose a local package, a package URL, or a FHIR server.
          </p>
          <Radio.Group
            value={packageTypePayload}
            onChange={handlePackageTypeChange}
            className="radio-group"
          >
            <Radio value="file">File</Radio>
            <Radio value="rest">Rest</Radio>
            <Radio value="fhir-server">FHIR Server</Radio>
          </Radio.Group>
        </Form.Item>
        {uploadFormItem}
        <Form.Item className="form-item">
          <h1 className="form-title">Select plan definition</h1>
          <p className="form-description">
            Select a plan definition for review. Recommend using a{' '}
            <span>
              <Link
                href="https://build.fhir.org/ig/HL7/cqf-recommendations/documentation-approach-12-03-cpg-plan.html#pathways"
                target="_blank"
              >
                Clinical Practice Guidelines Pathway
              </Link>
            </span>
            .
          </p>
          <Select
            onChange={handlePlanSelectionChange}
            value={planDefinitionPayload}
            placeholder={
              planDefinitionSelectionOptions == null
                ? 'Upload content to view plans'
                : 'Select a plan definition'
            }
            popupMatchSelectWidth={true}
            disabled={planDefinitionSelectionOptions == null}
          >
            {planDefinitionSelectionOptions?.map((planOption) => {
              const { label, type, value } = planOption
              return (
                <Option key={value} value={value}>
                  {`${label} (${type})`}
                </Option>
              )
            })}
          </Select>
        </Form.Item>
        <Form.Item className="button-group">
          <button
            type="submit"
            className={
              planDefinitionPayload == undefined ? 'button disabled' : 'button'
            }
          >
            View Content
          </button>
          <button
            type="submit"
            className="button button-secondary"
            onClick={resetForm}
          >
            Reset
          </button>
        </Form.Item>
      </Form>
    </>
  )
}

export default UploadSection
