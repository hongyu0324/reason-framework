import React from 'react'
import { LoadingOutlined } from '@ant-design/icons'
import { Spin } from 'antd'
// @ts-ignore - CSS imports are handled by the Next.js bundler
import '../styles/loadIndicator.css'

const LoadIndicator = () => (
  <div className="load-container">
    <h2>Loading</h2>
    <div className="load-icon">
      <Spin indicator={<LoadingOutlined spin />} />
    </div>
  </div>
)

export default LoadIndicator
