'use server'

import { NextRequest, NextResponse } from 'next/server'
import {
  toServerReachableEndpointUrl,
  toUserFacingEndpointText,
} from './endpointUrls'
import { ApplyVersion, resolveApplyEndpoint } from 'utils/fhirApplyEndpoint'

const getQuestionnaireCanonical = (questionnaire: fhir4.Questionnaire) => {
  if (questionnaire.url != null) {
    return questionnaire.url
  }

  const fallbackUrl = `http://example.org/Questionnaire/${questionnaire.id}`
  return questionnaire.version != null
    ? `${fallbackUrl}|${questionnaire.version}`
    : fallbackUrl
}

const getApplyOperationName = (endpointUrl: string): string => {
  try {
    const operationSegment =
      new URL(endpointUrl).pathname.split('/').filter(Boolean).pop() ?? ''
    return operationSegment.startsWith('$')
      ? decodeURIComponent(operationSegment)
      : '$apply'
  } catch {
    return '$apply'
  }
}

export interface ApplyPayload {
  dataPayload?: fhir4.Bundle
  subjectPayload: string
  cpgEngineEndpointPayload: string
  contentEndpointPayload?: string
  txEndpointPayload?: string
  dataEndpointPayload?: string
  planDefinition: fhir4.PlanDefinition
  questionnaire?: fhir4.Questionnaire
  includeRequestDetails?: boolean
  applyVersion?: ApplyVersion
}

export async function POST(req: NextRequest) {
  const {
    dataPayload,
    subjectPayload,
    cpgEngineEndpointPayload,
    contentEndpointPayload,
    txEndpointPayload,
    dataEndpointPayload,
    planDefinition,
    questionnaire,
    includeRequestDetails,
    applyVersion,
  } = (await req.json()) as ApplyPayload
  let applyEndpoint: ReturnType<typeof resolveApplyEndpoint>
  try {
    applyEndpoint = resolveApplyEndpoint(
      cpgEngineEndpointPayload,
      planDefinition?.id,
      applyVersion
    )
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Invalid CPG Engine Endpoint.'
    return NextResponse.json({ message }, { status: 400 })
  }

  if (applyEndpoint.instanceLevel && (dataPayload != null || questionnaire)) {
    return NextResponse.json(
      {
        message:
          'Instance-level $apply uses the selected subject on the FHIR Server and does not accept a Bundle or questionnaire payload.',
      },
      { status: 400 }
    )
  }

  const serverCpgEngineEndpoint = toServerReachableEndpointUrl(
    applyEndpoint.url
  )
  const serverContentEndpoint = contentEndpointPayload
    ? toServerReachableEndpointUrl(contentEndpointPayload)
    : undefined
  const serverTxEndpoint = txEndpointPayload
    ? toServerReachableEndpointUrl(txEndpointPayload)
    : undefined
  const serverDataEndpoint =
    dataEndpointPayload != null
      ? toServerReachableEndpointUrl(dataEndpointPayload)
      : undefined

  let parameters: fhir4.Parameters
  if (applyEndpoint.instanceLevel) {
    parameters = {
      resourceType: 'Parameters',
      parameter: [{ name: 'subject', valueString: subjectPayload }],
    }
  } else {
    if (!serverContentEndpoint || !serverTxEndpoint) {
      return NextResponse.json(
        { message: 'Content and Terminology endpoints are required.' },
        { status: 400 }
      )
    }
    parameters = {
      resourceType: 'Parameters',
      parameter: [
        {
          name: 'planDefinition',
          resource: planDefinition,
        },
        ...(dataPayload != null
          ? [{ name: 'data', resource: dataPayload }]
          : []),
        {
          name: 'subject',
          valueString: subjectPayload,
        },
        ...(serverDataEndpoint
          ? [
              {
                name: 'dataEndpoint',
                resource: {
                  resourceType: 'Endpoint',
                  address: serverDataEndpoint,
                  status: 'active',
                  payloadType: [
                    {
                      coding: [
                        {
                          code: 'data',
                        },
                      ],
                    },
                  ],
                  connectionType: {
                    code: 'hl7-fhir-rest',
                  },
                } as fhir4.Endpoint,
              },
            ]
          : []),
        {
          name: 'contentEndpoint',
          resource: {
            resourceType: 'Endpoint',
            address: serverContentEndpoint,
            status: 'active',
            payloadType: [
              {
                coding: [
                  {
                    code: 'content',
                  },
                ],
              },
            ],
            connectionType: {
              code: 'hl7-fhir-rest',
            },
          },
        },
        {
          name: 'terminologyEndpoint',
          resource: {
            resourceType: 'Endpoint',
            address: serverTxEndpoint,
            status: 'active',
            payloadType: [
              {
                coding: [
                  {
                    code: 'terminology',
                  },
                ],
              },
            ],
            connectionType: {
              code: 'hl7-fhir-rest',
            },
          },
        },
      ],
    }
  }
  if (questionnaire != null && !applyEndpoint.instanceLevel) {
    const questionnaireCanonical = getQuestionnaireCanonical(questionnaire)
    const bundle: fhir4.Bundle = {
      resourceType: 'Bundle',
      type: 'transaction',
      entry: [
        {
          fullUrl: questionnaireCanonical,
          resource: questionnaire,
          request: { method: 'PUT', url: `Questionnaire/${questionnaire.id}` },
        },
      ],
    }
    try {
      const response = await fetch('http://0.0.0.0:8080/fhir/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bundle),
      })
    } catch (e) {
      console.log('Unable to post questionnaire')
    }
  }
  try {
    const response = await fetch(serverCpgEngineEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(parameters),
    })

    const json = await response.json()

    if (!response.ok) {
      const operationName = getApplyOperationName(serverCpgEngineEndpoint)
      const message = toUserFacingEndpointText(
        `Error running ${operationName}: ${JSON.stringify(json)}`
      )
      console.error(`Error running ${operationName} (HTTP ${response.status})`)
      return NextResponse.json(
        includeRequestDetails
          ? {
              message: `Error running ${operationName} (HTTP ${response.status}).`,
              request: parameters,
              response: json,
            }
          : { message },
        { status: response.status }
      )
    }
    return NextResponse.json(
      includeRequestDetails ? { request: parameters, response: json } : json,
      { status: response.status }
    )
  } catch (error) {
    const message = toUserFacingEndpointText(
      `Problem fetching FHIR package: ${error}`
    )
    console.error(message)
    return NextResponse.json({ message }, { status: 500 })
  }
}
