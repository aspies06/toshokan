import { Fragment, useEffect, useRef, useState } from 'react';
import { listModels } from '@huggingface/hub';
import { toast } from 'react-toastify';
import Accordion from 'react-bootstrap/Accordion';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Form from 'react-bootstrap/Form';
import InputGroup from 'react-bootstrap/InputGroup';
import Modal from 'react-bootstrap/Modal';
import Spinner from 'react-bootstrap/Spinner';
import Tab from 'react-bootstrap/Tab';
import Tabs from 'react-bootstrap/Tabs';
import { AsyncTypeahead } from 'react-bootstrap-typeahead';
import 'react-bootstrap-typeahead/css/Typeahead.css';
import GearIcon from 'bootstrap-icons/icons/gear.svg';
import RefreshIcon from 'bootstrap-icons/icons/arrow-clockwise.svg';
import PlayIcon from 'bootstrap-icons/icons/play-fill.svg';
import StopIcon from 'bootstrap-icons/icons/stop-fill.svg';
import DownloadIcon from 'bootstrap-icons/icons/download.svg';

const OLLAMA = 'ollama';
const LLAMA_CPP = 'llama.cpp';
// Display labels for providers, keyed by provider name
const PROVIDER_LABELS = { [OLLAMA]: 'Ollama', [LLAMA_CPP]: 'Llama.cpp' };
const providerLabel = (name) => PROVIDER_LABELS[name] ?? name;

// Returns a { port } fragment, or nothing if the field isn't a valid number so the saved port is kept
const portSetting = (value) => {
    const port = parseInt(value);
    return Number.isNaN(port) ? {} : { port };
};

// Badge appearance for each provider server status
const STATUS_BADGES = {
    running: { bg: 'success', text: 'Running' },
    loading: { bg: 'warning', text: 'Loading model' },
    stopped: { bg: 'danger', text: 'Not running' },
    other: { bg: 'secondary', text: 'Port in use by another service' },
    checking: { bg: 'secondary', text: 'Checking...' },
    invalid: { bg: 'secondary', text: 'Invalid port' }
};

const StatusBadge = ({ status, className = 'ms-2' }) => {
    const { bg, text } = STATUS_BADGES[status];
    return <Badge bg={bg} className={className}>{text}</Badge>;
};

// Starts a stopped server, or stops a running one
const ServerControlButton = ({ status, isStarting, onStart, onStop }) => {
    const running = status === 'running';
    const label = running ? 'Stop Server' : 'Start Server';
    return (
        <Button
            variant="outline-secondary"
            title={label}
            aria-label={label}
            disabled={running ? false : status !== 'stopped' || isStarting}
            onClick={running ? onStop : onStart}>
            <img src={running ? StopIcon : PlayIcon} width={16} height={16} alt="" />
        </Button>
    );
};

// Tracks whether a provider's server is responding on the given port.
// Checks are debounced so typing in the port field doesn't fire a request per keystroke.
// Returns [status, check, recheck]: check shows "checking" while it runs, recheck updates the status only if it changes.
const useProviderStatus = (name, port, active) => {
    const [status, setStatus] = useState('checking');
    const [checkCount, setCheckCount] = useState(0);
    const quietRef = useRef(false);

    useEffect(() => {
        if (!active) return;
        const portNumber = parseInt(port);
        if (Number.isNaN(portNumber)) {
            setStatus('invalid');
            return;
        }
        let cancelled = false;
        if (!quietRef.current) setStatus('checking');
        quietRef.current = false;
        const timer = setTimeout(async () => {
            const result = await window.electronAPI.getProviderStatus(name, portNumber).catch(() => 'stopped');
            if (!cancelled) setStatus(result);
        }, 400);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [name, port, active, checkCount]);

    const check = () => {
        setStatus('checking');
        setCheckCount((count) => count + 1);
    };
    const recheck = () => {
        quietRef.current = true;
        setCheckCount((count) => count + 1);
    };
    return [status, check, recheck];
};

function Settings() {
    const [show, setShow] = useState(false);
    const [activeTab, setActiveTab] = useState('general');

    // General
    const [width, setWidth] = useState('');
    const [height, setHeight] = useState('');

    // Chat
    const [providerNames, setProviderNames] = useState([]);
    const [selectedProvider, setSelectedProvider] = useState('');

    // Ollama provider
    const [ollamaPort, setOllamaPort] = useState('');
    const [ollamaModel, setOllamaModel] = useState('');
    // Names of the models installed in Ollama
    const [ollamaModels, setOllamaModels] = useState([]);
    const [isOllamaLoading, setIsOllamaLoading] = useState(false);
    const [ollamaError, setOllamaError] = useState('');

    // Llama.cpp provider
    const [llamaPort, setLlamaPort] = useState('');
    const [llamaExecPath, setLlamaExecPath] = useState('');
    const [accessToken, setAccessToken] = useState('');
    const [llamaModel, setLlamaModel] = useState('');
    // Names of the models downloaded to the Hugging Face cache
    const [llamaModels, setLlamaModels] = useState([]);
    const [isLlamaModelsLoading, setIsLlamaModelsLoading] = useState(false);
    // Model chosen in the "Download Model" search field
    const [downloadSelection, setDownloadSelection] = useState([]);
    const [isDownloading, setIsDownloading] = useState(false);
    // Loading indicator for the Hugging Face model search
    const [isLlmLoading, setIsLlmLoading] = useState(false);
    // options for LLM models fetched from Hugging Face API
    const [llmOptions, setLlmOptions] = useState([]);

    const handleClose = () => setShow(false);
    const handleShow = async () => {
        await loadSettings();
        setActiveTab('general');
        setShow(true);
    };

    // Status is checked while the Providers tab is visible, or for the selected provider on the Chat tab
    const statusActive = (name) =>
        show && (activeTab === 'providers' || (activeTab === 'chat' && selectedProvider === name));
    const [ollamaStatus, checkOllamaStatus, recheckOllamaStatus] = useProviderStatus(OLLAMA, ollamaPort, statusActive(OLLAMA));
    const [llamaStatus, checkLlamaStatus, recheckLlamaStatus] = useProviderStatus(LLAMA_CPP, llamaPort, statusActive(LLAMA_CPP));

    // Provider whose server was just launched from this dialog; its status is polled until it settles
    const [startingProvider, setStartingProvider] = useState(null);
    const startingStatus = startingProvider === OLLAMA ? ollamaStatus : llamaStatus;
    useEffect(() => {
        if (!startingProvider || !show) return;
        const recheck = startingProvider === OLLAMA ? recheckOllamaStatus : recheckLlamaStatus;
        const timer = setInterval(recheck, 2000);
        return () => clearInterval(timer);
    }, [startingProvider, show]);
    useEffect(() => {
        if (startingProvider && startingStatus !== 'loading' && startingStatus !== 'checking') {
            setStartingProvider(null);
        }
    }, [startingProvider, startingStatus]);

    // Launches a provider's server, then re-checks its status
    const handleStartServer = async (name, config, check) => {
        const result = await window.electronAPI.startProvider(name, config)
            .catch((error) => ({ error: error.message }));
        if (result.error) {
            toast.error(result.error, { theme: 'colored' });
            return;
        }
        // Set together with the status reset so the poll effect never sees the stale 'stopped' status
        setStartingProvider(name);
        check();
    };

    // Stops a server launched by this app; servers started elsewhere must be stopped there
    const handleStopServer = async (name, check) => {
        const result = await window.electronAPI.stopProvider(name).catch(() => ({ stopped: false }));
        if (result.stopped) {
            check();
        } else {
            toast.info(`${providerLabel(name)} was not started by this app. Stop it outside of this app.`, { theme: 'colored' });
        }
    };

    // Fetch the models installed in Ollama
    const fetchOllamaModels = async (port) => {
        setIsOllamaLoading(true);
        setOllamaError('');
        try {
            setOllamaModels(await window.electronAPI.getOllamaModels(port));
        } catch (error) {
            console.error('Error fetching Ollama models:', error);
            setOllamaModels([]);
            setOllamaError(`Could not reach Ollama on port ${port}.`);
        } finally {
            setIsOllamaLoading(false);
        }
    };

    // Opens a file dialog to select the llama.cpp server executable
    const handleBrowseExecutable = async () => {
        try {
            const execPath = await window.electronAPI.selectExecutable();
            if (execPath) {
                setLlamaExecPath(execPath);
            }
        } catch (error) {
            console.error('Error selecting executable:', error);
        }
    };

    // Fetch the models downloaded for llama.cpp; a selected model that isn't downloaded is cleared
    const fetchLlamaModels = async () => {
        setIsLlamaModelsLoading(true);
        try {
            const models = await window.electronAPI.getLlamaModels();
            setLlamaModels(models);
            setLlamaModel((current) => (models.includes(current) ? current : ''));
        } catch (error) {
            console.error('Error fetching downloaded llama.cpp models:', error);
            setLlamaModels([]);
        } finally {
            setIsLlamaModelsLoading(false);
        }
    };

    // Downloads the model chosen in the search field, then refreshes the downloaded models
    const handleDownloadModel = async () => {
        const model = downloadSelection[0]?.label;
        if (!model) return;
        setIsDownloading(true);
        const result = await window.electronAPI.downloadLlamaModel({
            execPath: llamaExecPath,
            model,
            huggingFaceToken: accessToken
        }).catch((error) => ({ error: error.message }));
        setIsDownloading(false);
        if (result.error) {
            toast.error(result.error, { theme: 'colored' });
            return;
        }
        toast.success(`Downloaded ${model}`, { autoClose: 4000, theme: 'colored' });
        fetchLlamaModels();
    };

    // Fetch LLM Models (pipeline_tag=text-generation)
    const handleLLMSearch = async (query) => {
        setIsLlmLoading(true);
        try {
            const models = [];
            const modelStream = listModels({
                accessToken: accessToken,
                search: {
                    query: query,
                    tags: ["gguf"]
                },
                limit: 10,
                sort: "downloads",
                direction: "desc"
            });

            for await (const model of modelStream) {
                models.push({
                    id: model.name,
                    label: model.name,
                    downloads: model.downloads,
                    likes: model.likes,
                    updatedAt: model.lastModified,
                });
            }
            setLlmOptions(models);
        } catch (error) {
            console.error('Error fetching LLM models:', error);
        } finally {
            setIsLlmLoading(false);
        }
    };

    // Handles form submission
    const handleSubmit = (event) => {
        event.preventDefault();
        const newSettings = {
            chat: {
                selectedProvider: selectedProvider || null,
                providers: {
                    [OLLAMA]: {
                        ...portSetting(ollamaPort),
                        model: ollamaModel || null
                    },
                    [LLAMA_CPP]: {
                        ...portSetting(llamaPort),
                        execPath: llamaExecPath || null,
                        huggingFaceToken: accessToken || null,
                        // the selected downloaded model, as "user/repo:quant"
                        model: llamaModel || null
                    }
                }
            }
        };
        if (width && height) {
            newSettings.general = { windowDimensions: { width: parseInt(width), height: parseInt(height) } };
        }
        window.electronAPI.saveSettings(newSettings).then(() => {
            toast.success("Saved settings", {
                autoClose: 2000,
                hideProgressBar: true,
                theme: 'colored'
            })
        }).catch((err) => {
            console.error('Failed to save settings:', err);
        });
    };

    // loads the settings from settings.json
    const loadSettings = async () => {
        try {
            const settings = await window.electronAPI.getSettings();
            populateSettings(settings);
        } catch (error) {
            console.error('Error fetching settings:', error);
        }
    };

    // populate fields from settings
    const populateSettings = (settings) => {
        const { windowDimensions } = settings.general ?? {};
        setWidth(windowDimensions?.width?.toString() || '');
        setHeight(windowDimensions?.height?.toString() || '');

        const providers = settings.chat?.providers ?? {};
        setProviderNames(Object.values(providers).map((provider) => provider.name));
        setSelectedProvider(settings.chat?.selectedProvider ?? '');

        const ollama = providers[OLLAMA] ?? {};
        setOllamaPort(ollama.port?.toString() ?? '');
        setOllamaModel(ollama.model ?? '');
        fetchOllamaModels(ollama.port);

        const llamaCpp = providers[LLAMA_CPP] ?? {};
        setLlamaPort(llamaCpp.port?.toString() ?? '');
        setLlamaExecPath(llamaCpp.execPath ?? '');
        if (!llamaCpp.execPath) {
            // Fall back to the installer's default location; stays blank if it isn't there
            window.electronAPI.findLlamaExecutable()
                .then((execPath) => execPath && setLlamaExecPath(execPath))
                .catch((error) => console.error('Error locating llama executable:', error));
        }
        setAccessToken(llamaCpp.huggingFaceToken ?? '');
        setLlamaModel(llamaCpp.model ?? '');
        fetchLlamaModels();
    }


    // The saved model stays selectable even if it's no longer installed
    const ollamaModelOptions = ollamaModel && !ollamaModels.includes(ollamaModel)
        ? [ollamaModel, ...ollamaModels]
        : ollamaModels;

    // Summary rows for the provider selected on the Chat tab (reflects the current, possibly unsaved, form values)
    const providerSummaries = {
        [OLLAMA]: {
            status: ollamaStatus,
            port: ollamaPort,
            details: [['Model', ollamaModel]]
        },
        [LLAMA_CPP]: {
            status: llamaStatus,
            port: llamaPort,
            details: [['Model', llamaModel], ['Server executable', llamaExecPath]]
        }
    };
    const summary = providerSummaries[selectedProvider];

    return (
        <>
            <Button variant="light" size="lg" onClick={handleShow}>
                <img src={GearIcon} width={24} height={24} className="me-2" />
                Settings
            </Button>
            <Modal show={show} onHide={handleClose} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>Settings</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form id="settings-form" onSubmit={handleSubmit}>
                        <Tabs activeKey={activeTab} onSelect={(key) => setActiveTab(key)} className="mb-3">
                            <Tab eventKey="general" title="General">
                                <Form.Group controlId="window-dimensions" className="mb-3">
                                    <h5>Window Dimensions</h5>
                                    <div className="d-flex gap-3">
                                        <Form.Group className="flex-grow-1" controlId="width-input">
                                            <Form.Label className="mt-2">Width</Form.Label>
                                            <Form.Control
                                                type="number"
                                                placeholder="Enter width in pixels..."
                                                value={width}
                                                onChange={(e) => setWidth(e.target.value)} />
                                        </Form.Group>
                                        <Form.Group className="flex-grow-1" controlId="height-input">
                                            <Form.Label className="mt-2">Height</Form.Label>
                                            <Form.Control
                                                type="number"
                                                placeholder="Enter height in pixels..."
                                                value={height}
                                                onChange={(e) => setHeight(e.target.value)} />
                                        </Form.Group>
                                    </div>
                                </Form.Group>
                            </Tab>
                            <Tab eventKey="chat" title="Chat">
                                <Form.Group controlId="chat-provider" className="mb-3">
                                    <h5>Chat Provider</h5>
                                    <Form.Select
                                        value={selectedProvider}
                                        onChange={(e) => setSelectedProvider(e.target.value)}>
                                        <option value="">Select a provider...</option>
                                        {providerNames.map((name) => (
                                            <option key={name} value={name}>{providerLabel(name)}</option>
                                        ))}
                                    </Form.Select>
                                </Form.Group>
                                {summary && (
                                    <Card>
                                        <Card.Header>{providerLabel(selectedProvider)}</Card.Header>
                                        <Card.Body>
                                            <dl className="row mb-0">
                                                <dt className="col-sm-4">Status</dt>
                                                <dd className="col-sm-8"><StatusBadge status={summary.status} className="ms-0" /></dd>
                                                <dt className="col-sm-4">Port</dt>
                                                <dd className="col-sm-8">{summary.port || <span className="text-muted">Not set</span>}</dd>
                                                {summary.details.map(([label, value]) => (
                                                    <Fragment key={label}>
                                                        <dt className="col-sm-4">{label}</dt>
                                                        <dd className="col-sm-8 text-break">
                                                            {value || <span className="text-muted">Not set</span>}
                                                        </dd>
                                                    </Fragment>
                                                ))}
                                            </dl>
                                        </Card.Body>
                                    </Card>
                                )}
                            </Tab>
                            <Tab eventKey="providers" title="Providers">
                                <Accordion alwaysOpen defaultActiveKey={[OLLAMA, LLAMA_CPP]}>
                                    <Accordion.Item eventKey={OLLAMA}>
                                        <Accordion.Header>{providerLabel(OLLAMA)}<StatusBadge status={ollamaStatus} /></Accordion.Header>
                                        <Accordion.Body>
                                            <Form.Group controlId="ollama-port" className="mb-3">
                                                <Form.Label>Port</Form.Label>
                                                <InputGroup>
                                                    <Form.Control
                                                        type="number"
                                                        placeholder="Enter port..."
                                                        value={ollamaPort}
                                                        onChange={(e) => setOllamaPort(e.target.value)} />
                                                    <Button variant="outline-secondary" title="Check for Running Server" onClick={checkOllamaStatus}>
                                                        Check
                                                    </Button>
                                                    <ServerControlButton
                                                        status={ollamaStatus}
                                                        isStarting={startingProvider === OLLAMA}
                                                        onStart={() => handleStartServer(OLLAMA, { port: ollamaPort }, checkOllamaStatus)}
                                                        onStop={() => handleStopServer(OLLAMA, checkOllamaStatus)} />
                                                </InputGroup>
                                            </Form.Group>
                                            <Form.Group controlId="ollama-model">
                                                <Form.Label>Model</Form.Label>
                                                <InputGroup>
                                                    <Form.Select
                                                        value={ollamaModel}
                                                        disabled={isOllamaLoading}
                                                        onChange={(e) => setOllamaModel(e.target.value)}>
                                                        <option value="">
                                                            {isOllamaLoading ? 'Loading models...' : 'Select an installed model...'}
                                                        </option>
                                                        {ollamaModelOptions.map((name) => (
                                                            <option key={name} value={name}>{name}</option>
                                                        ))}
                                                    </Form.Select>
                                                    <Button
                                                        variant="outline-secondary"
                                                        title="Refresh"
                                                        aria-label="Refresh"
                                                        disabled={isOllamaLoading}
                                                        onClick={() => fetchOllamaModels(parseInt(ollamaPort))}>
                                                        <img src={RefreshIcon} width={16} height={16} alt="" />
                                                    </Button>
                                                </InputGroup>
                                                {ollamaError && <Form.Text className="text-danger">{ollamaError}</Form.Text>}
                                            </Form.Group>
                                        </Accordion.Body>
                                    </Accordion.Item>
                                    <Accordion.Item eventKey={LLAMA_CPP}>
                                        <Accordion.Header>{providerLabel(LLAMA_CPP)}<StatusBadge status={llamaStatus} /></Accordion.Header>
                                        <Accordion.Body>
                                            <Form.Group controlId="llama-port" className="mb-3">
                                                <Form.Label>Port</Form.Label>
                                                <InputGroup>
                                                    <Form.Control
                                                        type="number"
                                                        placeholder="Enter port..."
                                                        value={llamaPort}
                                                        onChange={(e) => setLlamaPort(e.target.value)} />
                                                    <Button variant="outline-secondary" title="Check for Running Server" onClick={checkLlamaStatus}>
                                                        Check
                                                    </Button>
                                                    <ServerControlButton
                                                        status={llamaStatus}
                                                        isStarting={startingProvider === LLAMA_CPP}
                                                        onStart={() => handleStartServer(LLAMA_CPP, {
                                                            port: llamaPort,
                                                            execPath: llamaExecPath,
                                                            model: llamaModel,
                                                            huggingFaceToken: accessToken
                                                        }, checkLlamaStatus)}
                                                        onStop={() => handleStopServer(LLAMA_CPP, checkLlamaStatus)} />
                                                </InputGroup>
                                            </Form.Group>
                                            <Form.Group controlId="llama-exec-path" className="mb-3">
                                                <Form.Label>Server Executable</Form.Label>
                                                <InputGroup>
                                                    <Form.Control
                                                        type="text"
                                                        readOnly
                                                        placeholder="Select the llama.cpp server executable..."
                                                        value={llamaExecPath} />
                                                    <Button variant="outline-secondary" onClick={handleBrowseExecutable}>
                                                        Browse...
                                                    </Button>
                                                    <Button
                                                        variant="outline-secondary"
                                                        disabled={!llamaExecPath}
                                                        onClick={() => setLlamaExecPath('')}>
                                                        Clear
                                                    </Button>
                                                </InputGroup>
                                            </Form.Group>
                                            <Form.Group controlId="llama-model" className="mb-3">
                                                <Form.Label>Model</Form.Label>
                                                <InputGroup>
                                                    <Form.Select
                                                        value={llamaModel}
                                                        disabled={isLlamaModelsLoading}
                                                        onChange={(e) => setLlamaModel(e.target.value)}>
                                                        <option value="">
                                                            {isLlamaModelsLoading ? 'Loading models...' : 'Select a downloaded model...'}
                                                        </option>
                                                        {llamaModels.map((name) => (
                                                            <option key={name} value={name}>{name}</option>
                                                        ))}
                                                    </Form.Select>
                                                    <Button
                                                        variant="outline-secondary"
                                                        title="Refresh"
                                                        aria-label="Refresh"
                                                        disabled={isLlamaModelsLoading}
                                                        onClick={fetchLlamaModels}>
                                                        <img src={RefreshIcon} width={16} height={16} alt="" />
                                                    </Button>
                                                </InputGroup>
                                            </Form.Group>
                                            <Form.Group controlId="hf-model">
                                                <Form.Label>Hugging Face Token</Form.Label>
                                                <Form.Control
                                                    type="text"
                                                    placeholder="Enter Access Token..."
                                                    value={accessToken}
                                                    onChange={(e) => setAccessToken(e.target.value)}
                                                />
                                                <Form.Label className="mt-3">Download Model</Form.Label>
                                                <InputGroup>
                                                    <AsyncTypeahead
                                                        id="llm-model"
                                                        labelKey="label"
                                                        onChange={setDownloadSelection}
                                                        onSearch={handleLLMSearch}
                                                        options={llmOptions}
                                                        selected={downloadSelection}
                                                        placeholder="Search Hugging Face, or enter user/repo:quant..."
                                                        isLoading={isLlmLoading}
                                                        delay={350}    // Built-in debounce delay
                                                        minLength={2}
                                                        allowNew
                                                        newSelectionPrefix="Download: "
                                                        filterBy={() => true}
                                                        promptText="Type at least 2 characters to search..."
                                                        searchText="Searching Hugging Face..."
                                                        emptyLabel="No LLMs found."
                                                    />
                                                    <Button
                                                        variant="outline-secondary"
                                                        title="Download Model"
                                                        aria-label="Download Model"
                                                        disabled={isDownloading || downloadSelection.length === 0}
                                                        onClick={handleDownloadModel}>
                                                        {isDownloading
                                                            ? <Spinner animation="border" size="sm" />
                                                            : <img src={DownloadIcon} width={16} height={16} alt="" />}
                                                    </Button>
                                                </InputGroup>
                                            </Form.Group>
                                        </Accordion.Body>
                                    </Accordion.Item>
                                </Accordion>
                            </Tab>
                        </Tabs>
                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={handleClose}>
                        Close
                    </Button>
                    <Button
                        variant="primary"
                        type="submit"
                        form="settings-form">
                        Save
                    </Button>
                </Modal.Footer>
            </Modal>
        </>
    );
}

export default Settings;
