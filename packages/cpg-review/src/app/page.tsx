'use client'
import './utils/antdReactCompatibility'
import { useState, useEffect } from 'react'
import BrowserResolver from './resolver/browser'
import {
  PlanDefinitionSelectionOption,
  UploadSectionProps,
} from './components/UploadSection'
import { NodeContent } from './types/NodeProps'
import { message, UploadFile } from 'antd'
import Header from './components/Header'
import ContentSection from './components/ContentSection'
import dynamic from 'next/dynamic'
import LoadIndicator from './components/LoadIndicator'
import { loadPackage } from './utils/packageStorage'
import {
  extractBundlesFromResolver,
  indexPackageBundles,
} from './utils/packageBundleExtractor'

const UploadSection = dynamic(() => import('@/components/UploadSection'), {
  ssr: false,
  loading: () => <LoadIndicator />,
})

export type SidePanelView = 'apply' | 'narrative' | undefined

export default function App() {
  const [resolver, setResolver] = useState<BrowserResolver | undefined>()
  const [planDefinition, setPlanDefinition] = useState<
    fhir4.PlanDefinition | undefined
  >()
  const [narrativeContent, setNarrativeContent] = useState<
    NodeContent | undefined
  >()
  const [sidePanelView, setSidePanelView] = useState<SidePanelView>(undefined)
  const [showUploadPage, setShowUploadPage] = useState<boolean>(true)
  const [selectedNode, setSelectedNode] = useState<string | undefined>()
  const [restoring, setRestoring] = useState(true)

  /** Page.tsx manages upload form payload to preserve form after submit */
  const [packageTypePayload, setPackageTypePayload] = useState<string>('file')
  const [endpointPayload, setEndpointPayload] = useState<string | undefined>()
  const [fileList, setFileList] = useState<UploadFile<any>[]>([])
  const [planDefinitionSelectionOptions, setPlanDefinitionSelectionOptions] =
    useState<PlanDefinitionSelectionOption[]>()
  const [planDefinitionPayload, setPlanDefinitionPayload] = useState<
    string | undefined
  >()

  useEffect(() => {
    let active = true
    const restore = async () => {
      try {
        const storedContent = localStorage.getItem('resolver')
        const storedPlan = localStorage.getItem('planDefinition')
        const selectedCanonical = localStorage.getItem('selectedPlanCanonical')
        let blob: Blob | undefined
        try {
          blob = await loadPackage()
        } catch (error) {
          if (!storedContent) throw error
          console.error('Unable to access package storage:', error)
          if (active) {
            message.warning('Unable to access browser package storage.')
          }
        }
        const browserResolver = blob
          ? await new BrowserResolver().decompress(blob)
          : storedContent
          ? new BrowserResolver(storedContent)
          : undefined
        if (!active) return
        if (blob && !browserResolver) {
          throw new Error('Unable to decompress saved package')
        }
        if (browserResolver) {
          indexPackageBundles(extractBundlesFromResolver(browserResolver))
          setResolver(browserResolver)
          const selectedPlan = selectedCanonical
            ? browserResolver.resolveCanonical(selectedCanonical)
            : storedPlan
            ? JSON.parse(storedPlan)
            : undefined
          if (selectedPlan?.resourceType === 'PlanDefinition') {
            setPlanDefinition(selectedPlan)
            setPlanDefinitionPayload(selectedCanonical ?? selectedPlan.url)
          }
        }
      } catch (error) {
        if (active) {
          console.error('Unable to restore saved package:', error)
          message.warning(
            'Unable to restore saved content from browser storage.'
          )
        }
      } finally {
        if (active) setRestoring(false)
      }
    }
    restore()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    setSelectedNode(undefined)
    setNarrativeContent(undefined)
    setSidePanelView(undefined)
    if (resolver instanceof BrowserResolver && planDefinition != null) {
      setShowUploadPage(false)
    } else {
      setShowUploadPage(true)
    }
  }, [resolver, planDefinition])

  useEffect(() => {
    if (narrativeContent != null && selectedNode != null) {
      setSidePanelView('narrative')
    }
  }, [selectedNode])

  const contentSectionProps = {
    resolver,
    planDefinition,
    narrativeContent,
    setNarrativeContent,
    setSelectedNode,
    setSidePanelView,
    sidePanelView,
    endpointPayload,
    selectedNode,
  }

  const uploadSectionProps: UploadSectionProps = {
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
  }

  return (
    <div className="app-container">
      <div className="header-container">
        <Header
          resolver={resolver}
          planDefinition={planDefinition}
          showUploadPage={showUploadPage}
          setShowUploadPage={setShowUploadPage}
        />
      </div>
      <div className="content-container">
        {restoring ? (
          <LoadIndicator />
        ) : !showUploadPage ? (
          <ContentSection {...contentSectionProps} />
        ) : (
          <UploadSection {...uploadSectionProps} />
        )}
      </div>
    </div>
  )
}
