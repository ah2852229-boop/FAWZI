
import React, { useState, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';

// FIX: Define User interface to provide strong typing for user objects.
interface User {
    name: string;
    email: string;
    password?: string;
    address: string;
    profilePicture: string;
}

const MOCK_DB = {
    USERS: 'neighbornet_users',
    POSTS: 'neighbornet_posts',
    CURRENT_USER: 'neighbornet_currentUser',
    NOTIFICATIONS: 'neighbornet_notifications',
};

const getFromDB = (key) => {
    try {
        const data = localStorage.getItem(key);
        return data ? JSON.parse(data) : [];
    } catch (error) {
        console.error(`Error reading from localStorage key “${key}”:`, error);
        return [];
    }
};

const saveToDB = (key, data) => {
    try {
        localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
        console.error(`Error saving to localStorage key “${key}”:`, error);
    }
};

const getInitialUser = (): User | null => {
    try {
        const userJson = localStorage.getItem(MOCK_DB.CURRENT_USER);
        return userJson ? JSON.parse(userJson) : null;
    } catch (error) {
        console.error('Could not parse user from localStorage', error);
        return null;
    }
};

// Helper to find mentions in text and return user names
// FIX: Add types to function parameters to resolve 'property does not exist on type unknown' errors.
const findMentions = (text: string, userMap: Record<string, User>, authorName: string) => {
    if (!text) return [];
    const mentionRegex = /@(\w+)/g;
    const mentionedNames = new Set();
    let match;

    const usersByName = Object.values(userMap).reduce((acc: Record<string, User>, user) => {
        // Simple mapping, assumes unique names for this MVP
        acc[user.name.toLowerCase()] = user;
        return acc;
    }, {});
    
    while ((match = mentionRegex.exec(text)) !== null) {
        const username = match[1].toLowerCase();
        const mentionedUser = usersByName[username];
        
        if (mentionedUser && mentionedUser.name !== authorName) {
            mentionedNames.add(mentionedUser.name);
        }
    }
    
    return Array.from(mentionedNames);
};

const App = () => {
    const [currentUser, setCurrentUser] = useState<User | null>(getInitialUser);
    const [view, setView] = useState('feed'); // Manages view inside the app ('feed', 'profile')
    const [authView, setAuthView] = useState('login'); // Manages login/signup view
    const [posts, setPosts] = useState(() => getFromDB(MOCK_DB.POSTS));
    // FIX: Type the 'users' state with the User interface.
    const [users, setUsers] = useState<User[]>(() => getFromDB(MOCK_DB.USERS));
    const [notifications, setNotifications] = useState(() => getFromDB(MOCK_DB.NOTIFICATIONS));
    const [modal, setModal] = useState({ isOpen: false, type: null, data: null });

    // --- Data Persistence using useEffect ---
    useEffect(() => {
        saveToDB(MOCK_DB.POSTS, posts);
    }, [posts]);

    useEffect(() => {
        saveToDB(MOCK_DB.USERS, users);
    }, [users]);

    useEffect(() => {
        saveToDB(MOCK_DB.NOTIFICATIONS, notifications);
    }, [notifications]);

    useEffect(() => {
        if (currentUser) {
            saveToDB(MOCK_DB.CURRENT_USER, currentUser);
        } else {
            localStorage.removeItem(MOCK_DB.CURRENT_USER);
        }
    }, [currentUser]);
    // --- End of Data Persistence ---

    const userMap = useMemo(() => {
        // FIX: Provide a type for the accumulator to ensure userMap is correctly typed.
        return users.reduce((acc, user) => {
            acc[user.name] = user;
            return acc;
        }, {} as Record<string, User>);
    }, [users]);
    
    const addNotification = (notification) => {
        setNotifications(prev => [...prev, notification]);
    };

    const markNotificationsAsRead = () => {
        setNotifications(prev => prev.map(n => 
            n.recipientName === currentUser.name ? { ...n, read: true } : n
        ));
    };

    const openModal = (type, data = null) => {
        setModal({ isOpen: true, type, data });
    };

    const closeModal = () => {
        setModal({ isOpen: false, type: null, data: null });
    };

    const addPost = (newPost) => {
        setPosts(prev => [newPost, ...prev]);

        // Handle mentions
        const mentionedUsers = findMentions(newPost.description, userMap, currentUser.name);
        mentionedUsers.forEach(name => {
            addNotification({
                id: Date.now() + Math.random(),
                recipientName: name,
                authorName: currentUser.name,
                text: 'mentioned you in a post',
                postId: newPost.id,
                read: false,
                timestamp: Date.now()
            });
        });
    };

    const updatePost = (updatedPost) => {
        setPosts(prev => prev.map(p => p.id === updatedPost.id ? updatedPost : p));
        
        // Handle mentions
        const mentionedUsers = findMentions(updatedPost.description, userMap, currentUser.name);
        mentionedUsers.forEach(name => {
             addNotification({
                id: Date.now() + Math.random(),
                recipientName: name,
                authorName: currentUser.name,
                text: 'mentioned you in a post',
                postId: updatedPost.id,
                read: false,
                timestamp: Date.now()
            });
        });
    };

    const addComment = (postId, comment) => {
        setPosts(prev => prev.map(p => {
            if (p.id === postId) {
                const newComments = p.comments ? [...p.comments, comment] : [comment];
                return { ...p, comments: newComments };
            }
            return p;
        }));

        // Handle mentions
        const mentionedUsers = findMentions(comment.text, userMap, currentUser.name);
        mentionedUsers.forEach(name => {
             addNotification({
                id: Date.now() + Math.random(),
                recipientName: name,
                authorName: currentUser.name,
                text: 'mentioned you in a comment',
                postId: postId,
                read: false,
                timestamp: Date.now()
            });
        });
    };
    
    const addUser = (newUser) => {
        setUsers(prev => [...prev, newUser]);
    }
    
    const updateUser = (updatedUser) => {
        setUsers(prev => prev.map(u => u.name === updatedUser.name ? updatedUser : u));
        setCurrentUser(updatedUser);
    };

    const logout = () => {
        setCurrentUser(null);
    };
    
    const renderModal = () => {
        if (!modal.isOpen) return null;
        return (
            <div style={styles.modalOverlay} onClick={closeModal}>
                <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                    <button onClick={closeModal} style={styles.closeButton}>&times;</button>
                    {modal.type === 'postForm' && <PostForm addPost={addPost} updatePost={updatePost} currentUser={currentUser} closeModal={closeModal} postToEdit={modal.data} users={users} />}
                    {modal.type === 'feedback' && <FeedbackForm closeModal={closeModal} />}
                    {modal.type === 'guidelines' && <CommunityGuidelines />}
                </div>
            </div>
        );
    }
    
    if (!currentUser) {
        return authView === 'signup' ? 
            <SignUp setView={setAuthView} addUser={addUser} setCurrentUser={setCurrentUser} /> : 
            <Login setView={setAuthView} setCurrentUser={setCurrentUser} users={users}/>;
    }

    const renderAppView = () => {
        switch (view) {
            case 'feed':
                return <Feed posts={posts} userMap={userMap} currentUser={currentUser} openModal={openModal} addComment={addComment} users={users} />;
            case 'profile':
                return <Profile currentUser={currentUser} posts={posts.filter(p => p.authorName === currentUser.name)} updateUser={updateUser} openModal={openModal} addComment={addComment} userMap={userMap} users={users} />;
            default:
                return <Feed posts={posts} userMap={userMap} currentUser={currentUser} openModal={openModal} addComment={addComment} users={users} />;
        }
    };

    return (
        <div style={styles.appContainer}>
            <Header setView={setView} logout={logout} notifications={notifications} currentUser={currentUser} userMap={userMap} markNotificationsAsRead={markNotificationsAsRead} />
            <main>
                {renderAppView()}
            </main>
            <FloatingActionButton onClick={() => openModal('postForm')} icon="+" />
            <FeedbackButton onClick={() => openModal('feedback')} />
            {renderModal()}
        </div>
    );
};

const Header = ({ setView, logout, notifications, currentUser, userMap, markNotificationsAsRead }) => {
    const [showNotifications, setShowNotifications] = useState(false);
    
    const unreadCount = notifications.filter(n => n.recipientName === currentUser.name && !n.read).length;
    
    const userNotifications = notifications
        .filter(n => n.recipientName === currentUser.name)
        .sort((a, b) => b.timestamp - a.timestamp);

    const handleNotificationClick = () => {
        setShowNotifications(!showNotifications);
        if (!showNotifications && unreadCount > 0) {
            markNotificationsAsRead();
        }
    };
    
    return (
        <header style={styles.header}>
            <h1 style={styles.logo} onClick={() => setView('feed')}>شارعنا</h1>
            <nav style={styles.nav}>
                <button style={styles.navButton} onClick={() => setView('feed')}>Feed</button>
                <button style={styles.navButton} onClick={() => setView('profile')}>Profile</button>
                <div style={{ position: 'relative' }}>
                    <button style={styles.navButton} onClick={handleNotificationClick}>
                        Notifications {unreadCount > 0 && <span style={styles.notificationBadge}>{unreadCount}</span>}
                    </button>
                    {showNotifications && (
                        <div style={styles.notificationsDropdown}>
                            {userNotifications.length > 0 ? userNotifications.map(n => {
                                const author = userMap[n.authorName];
                                return (
                                <div key={n.id} style={styles.notificationItem}>
                                    <strong>{author ? author.name : 'Someone'}</strong> {n.text}
                                </div>
                                )
                            }) : <div style={styles.notificationItem}>No notifications yet.</div>}
                        </div>
                    )}
                </div>
                <button style={styles.navButton} onClick={logout}>Logout</button>
            </nav>
        </header>
    );
};


const Login = ({ setView, setCurrentUser, users }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');

    const handleLogin = (e) => {
        e.preventDefault();
        const user = users.find(u => u.name === name && u.password === password);
        if (user) {
            setCurrentUser(user);
        } else {
            setError('Invalid username or password.');
        }
    };

    return (
        <div style={styles.authContainer}>
            <h2 style={styles.title}>Welcome Back!</h2>
            <form onSubmit={handleLogin}>
                <input type="text" placeholder="Username" value={name} onChange={e => setName(e.target.value)} required />
                <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
                {error && <p style={styles.error}>{error}</p>}
                <button type="submit" className="btn-primary" style={{width: '100%'}}>Log In</button>
            </form>
            <p style={styles.authSwitch}>Don't have an account? <span style={styles.link} onClick={() => setView('signup')}>Sign up</span></p>
        </div>
    );
};

const SignUp = ({ setView, addUser, setCurrentUser }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [address, setAddress] = useState('');
    const [agreed, setAgreed] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        navigator.geolocation.getCurrentPosition(
            (position) => {
                setAddress(`Lat: ${position.coords.latitude.toFixed(4)}, Lon: ${position.coords.longitude.toFixed(4)}`);
            },
            () => {
                console.log("Geolocation permission denied. Please enter address manually.");
            }
        );
    }, []);

    const handleSignUp = (e) => {
        e.preventDefault();
        if(!agreed) {
            setError("You must agree to the community guidelines.");
            return;
        }
        const users = getFromDB(MOCK_DB.USERS);
        if(users.find(u => u.name.toLowerCase() === name.toLowerCase())) {
            setError("An account with this username already exists.");
            return;
        }
        if(users.find(u => u.email === email)) {
            setError("An account with this email already exists.");
            return;
        }

        const newUser = { name, email, password, address, profilePicture: `https://i.pravatar.cc/150?u=${email}` };
        addUser(newUser);
        setCurrentUser(newUser);
    };
    
    return (
        <div style={styles.authContainer}>
            <h2 style={styles.title}>انضم إلى شارعنا</h2>
            <form onSubmit={handleSignUp}>
                <input type="text" placeholder="Username" value={name} onChange={e => setName(e.target.value)} required />
                <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
                <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
                <input type="text" placeholder="Address (auto-filled with location)" value={address} onChange={e => setAddress(e.target.value)} required />
                <div style={styles.checkboxContainer}>
                    <input type="checkbox" id="terms" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
                    <label htmlFor="terms">I agree to the <span style={styles.link} onClick={(e) => {e.preventDefault(); alert('Community Guidelines: Be kind, be respectful, and be a good neighbor. No spam or commercial activity. Report any issues.')}}>Community Guidelines</span></label>
                </div>
                {error && <p style={styles.error}>{error}</p>}
                <button type="submit" className="btn-primary" style={{width: '100%'}}>Sign Up</button>
            </form>
            <p style={styles.authSwitch}>Already have an account? <span style={styles.link} onClick={() => setView('login')}>Log in</span></p>
        </div>
    );
};

const haversineDistance = (coords1, coords2) => {
    if (!coords1 || !coords2) return Infinity;

    const toRad = (x) => (x * Math.PI) / 180;
    const R = 6371; // Earth's radius in kilometers

    const dLat = toRad(coords2.lat - coords1.lat);
    const dLon = toRad(coords2.lon - coords1.lon);
    const lat1 = toRad(coords1.lat);
    const lat2 = toRad(coords2.lat);

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c;

    return d; // Distance in kilometers
};

const Feed = ({ posts, userMap, currentUser, openModal, addComment, users }) => {
    const [filter, setFilter] = useState('All');
    const [viewMode, setViewMode] = useState('list'); // 'list' or 'map'
    
    const NEARBY_RADIUS_KM = 5; // 5km radius for "nearby"

    const currentUserCoords = useMemo(() => parseCoordinates(currentUser.address), [currentUser.address]);

    const filteredPosts = useMemo(() => {
        let sortedPosts = [...posts].sort((a,b) => b.timestamp - a.timestamp);

        if (filter === 'Nearby') {
            if (!currentUserCoords) return [];
            return sortedPosts.filter(post => {
                const author = userMap[post.authorName];
                if (!author || !author.address) return false;
                const authorCoords = parseCoordinates(author.address);
                if (!authorCoords) return false;
                
                const distance = haversineDistance(currentUserCoords, authorCoords);
                return distance <= NEARBY_RADIUS_KM;
            });
        }

        if (filter !== 'All') {
            return sortedPosts.filter(post => post.postType === filter);
        }

        return sortedPosts;
    }, [posts, filter, currentUserCoords, userMap]);

    return (
        <div>
            <div style={styles.controlsContainer}>
                 <div style={styles.filterContainer}>
                    <button style={viewMode === 'list' ? styles.filterButtonActive : styles.filterButton} onClick={() => setViewMode('list')}>List View</button>
                    <button style={viewMode === 'map' ? styles.filterButtonActive : styles.filterButton} onClick={() => setViewMode('map')}>Map View</button>
                </div>
                <div style={styles.filterContainer}>
                    <button style={filter === 'All' ? styles.filterButtonActive : styles.filterButton} onClick={() => setFilter('All')}>All</button>
                    <button 
                        style={filter === 'Nearby' ? styles.filterButtonActive : styles.filterButton} 
                        onClick={() => setFilter('Nearby')}
                        disabled={!currentUserCoords}
                        title={!currentUserCoords ? "Your location is not available" : "Filter posts within 5km"}
                    >
                        Nearby
                    </button>
                    <button style={filter === 'Request' ? styles.filterButtonActive : styles.filterButton} onClick={() => setFilter('Request')}>Requests</button>
                    <button style={filter === 'Offer' ? styles.filterButtonActive : styles.filterButton} onClick={() => setFilter('Offer')}>Offers</button>
                </div>
            </div>
            {viewMode === 'list' ? (
                <div>
                {filteredPosts.length > 0 ? filteredPosts.map(post => (
                    <PostCard key={post.id} post={post} author={userMap[post.authorName]} currentUser={currentUser} openModal={openModal} addComment={addComment} userMap={userMap} users={users} />
                )) : <p style={styles.emptyState}>{filter === 'Nearby' && !currentUserCoords ? 'Your location is not set. Please update your profile.' : 'No posts match the current filter.'}</p>}
                </div>
            ) : (
                <MapView posts={filteredPosts} userMap={userMap} />
            )}
        </div>
    );
};


const parseCoordinates = (address) => {
    if (!address || typeof address !== 'string') return null;
    const match = address.match(/Lat: ([\d.-]+), Lon: ([\d.-]+)/);
    if (match && match.length === 3) {
        return { lat: parseFloat(match[1]), lon: parseFloat(match[2]) };
    }
    return null;
};

const MapView = ({ posts, userMap }) => {
    const BOUNDING_BOX = { minLat: -90, maxLat: 90, minLon: -180, maxLon: 180 };

    const postsWithCoords = posts.map(post => {
        const author = userMap[post.authorName];
        const coords = author ? parseCoordinates(author.address) : null;
        return { ...post, coords };
    }).filter(p => p.coords !== null);

    return (
        <div style={styles.mapContainer}>
            {postsWithCoords.map(post => {
                const { lat, lon } = post.coords;
                const percentY = ((lat - BOUNDING_BOX.minLat) / (BOUNDING_BOX.maxLat - BOUNDING_BOX.minLat)) * 100;
                const percentX = ((lon - BOUNDING_BOX.minLon) / (BOUNDING_BOX.maxLon - BOUNDING_BOX.minLon)) * 100;

                const dotStyle = {
                    ...styles.mapDot,
                    top: `${100 - percentY}%`, 
                    left: `${percentX}%`,
                    backgroundColor: post.postType === 'Request' ? 'var(--warning-color)' : 'var(--success-color)',
                };
                
                return (
                    <div key={post.id} style={dotStyle} title={post.title}></div>
                );
            })}
             {postsWithCoords.length === 0 && <p style={styles.emptyState}>No posts with location data to display.</p>}
        </div>
    );
};

// FIX: Add types to function parameters to resolve 'property does not exist on type unknown' errors.
const renderWithMentions = (text: string, userMap: Record<string, User>) => {
    if (!text) return text;
    const userNames = Object.values(userMap).map(u => u.name.toLowerCase());
    const mentionRegex = /@(\w+)/g;

    let lastIndex = 0;
    const result = [];
    let match;

    while ((match = mentionRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            result.push(text.substring(lastIndex, match.index));
        }
        
        const username = match[1].toLowerCase();
        const userExists = userNames.includes(username);

        if (userExists) {
            result.push(<strong key={match.index} style={{ color: 'var(--primary-color)' }}>{match[0]}</strong>);
        } else {
            result.push(match[0]);
        }
        
        lastIndex = mentionRegex.lastIndex;
    }

    if (lastIndex < text.length) {
        result.push(text.substring(lastIndex));
    }

    return result.length > 0 ? result : text;
}


const PostCard: React.FC<{ post: any, author: any, currentUser: any, openModal: (type: string, data?: any) => void, addComment: (postId: number, comment: any) => void, userMap: any, users: any[] }> = ({ post, author, currentUser, openModal, addComment, userMap, users }) => {
    const [showComments, setShowComments] = useState(false);
    const [newComment, setNewComment] = useState('');
    const [mentionQuery, setMentionQuery] = useState('');

    if (!author) return null; // Don't render if author not found
    
    const handleCommentChange = (e) => {
        const text = e.target.value;
        setNewComment(text);
        const mentionMatch = text.match(/@(\w+)$/);
        if (mentionMatch) {
            setMentionQuery(mentionMatch[1]);
        } else {
            setMentionQuery('');
        }
    };

    const handleMentionSelect = (user) => {
        setNewComment(newComment.replace(/@(\w+)$/, `@${user.name} `));
        setMentionQuery('');
        document.getElementById(`comment-input-${post.id}`)?.focus();
    };

    const mentionSuggestions = useMemo(() => {
        if (!mentionQuery) return [];
        return users.filter(user =>
            user.name.toLowerCase().startsWith(mentionQuery.toLowerCase()) && user.name !== currentUser.name
        );
    }, [mentionQuery, users, currentUser.name]);

    const handleCommentSubmit = (e) => {
        e.preventDefault();
        if (!newComment.trim()) return;
        const comment = {
            id: Date.now(),
            authorName: currentUser.name,
            text: newComment,
            timestamp: Date.now(),
        };
        addComment(post.id, comment);
        setNewComment('');
        setMentionQuery('');
    };

    const postTypeStyle = {
        ...styles.tag,
        backgroundColor: post.postType === 'Request' ? 'var(--warning-color)' : 'var(--success-color)',
    };
    
    return (
        <div style={styles.card}>
            <div style={styles.cardHeader}>
                <div style={styles.authorInfo}>
                    <img src={author.profilePicture} alt={author.name} style={styles.avatar} />
                    <div>
                        <p style={styles.authorName}>{author.name}</p>
                        <p style={styles.postDate}>{new Date(post.timestamp).toLocaleDateString()}</p>
                    </div>
                </div>
                 <span style={postTypeStyle}>{post.postType}</span>
            </div>
            {post.image && <img src={post.image} alt={post.title} style={styles.postImage} />}
            <h3 style={styles.postTitle}>{post.title}</h3>
            <p style={styles.postDescription}>{renderWithMentions(post.description, userMap)}</p>
             <span style={{...styles.tag, backgroundColor: '#e5e5ea', color: '#6c6c70'}}>{post.category}</span>
            <div style={styles.cardActions}>
                 <button className="btn-primary" onClick={() => alert(`Contact ${author.name} at ${author.email}`)}>Contact</button>
                 {currentUser && currentUser.name === post.authorName && (
                    <button className="btn-secondary" onClick={() => openModal('postForm', post)}>Edit</button>
                 )}
                 <button className="btn-secondary" onClick={() => alert('Thank you for your report. A moderator will review this post.')}>Report</button>
            </div>
            <div style={styles.commentSection}>
                <button style={styles.commentsToggle} onClick={() => setShowComments(!showComments)}>
                    {showComments ? 'Hide' : 'Show'} Comments ({post.comments?.length || 0})
                </button>
                {showComments && (
                    <div>
                        <div style={styles.commentList}>
                            {post.comments && post.comments.length > 0 ? (
                                post.comments.sort((a,b) => a.timestamp - b.timestamp).map(comment => {
                                    const commentAuthor = userMap[comment.authorName];
                                    if (!commentAuthor) return null;
                                    return (
                                        <div key={comment.id} style={styles.comment}>
                                            <img src={commentAuthor.profilePicture} alt={commentAuthor.name} style={styles.commentAvatar} />
                                            <div>
                                                <p style={styles.authorName}>{commentAuthor.name}</p>
                                                <p>{renderWithMentions(comment.text, userMap)}</p>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <p style={styles.emptyStateSmall}>No comments yet. Be the first to comment!</p>
                            )}
                        </div>
                        <form onSubmit={handleCommentSubmit} style={{...styles.commentInputContainer, position: 'relative'}}>
                            <input
                                id={`comment-input-${post.id}`}
                                type="text"
                                style={styles.commentInput}
                                value={newComment}
                                onChange={handleCommentChange}
                                placeholder="Add a comment... @mention"
                                required
                            />
                            <button type="submit" className="btn-primary" style={{ borderRadius: '8px 0 0 8px' }}>Post</button>
                             {mentionSuggestions.length > 0 && (
                                <div style={styles.suggestionsContainer}>
                                    {mentionSuggestions.map(user => (
                                        <div key={user.email} style={styles.suggestionItem} onClick={() => handleMentionSelect(user)}>
                                            {user.name}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
};

const PostForm = ({ addPost, updatePost, currentUser, closeModal, postToEdit, users }) => {
    const isEditing = !!postToEdit;
    const [postType, setPostType] = useState(isEditing ? postToEdit.postType : 'Request');
    const [category, setCategory] = useState(isEditing ? postToEdit.category : 'Goods');
    const [title, setTitle] = useState(isEditing ? postToEdit.title : '');
    const [description, setDescription] = useState(isEditing ? postToEdit.description : '');
    const [image, setImage] = useState(isEditing ? postToEdit.image : null);
    const [mentionQuery, setMentionQuery] = useState('');
    
    const handleDescriptionChange = (e) => {
        const text = e.target.value;
        setDescription(text);
        const mentionMatch = text.match(/@(\w+)$/);
        if (mentionMatch) {
            setMentionQuery(mentionMatch[1]);
        } else {
            setMentionQuery('');
        }
    };

    const handleMentionSelect = (user) => {
        setDescription(description.replace(/@(\w+)$/, `@${user.name} `));
        setMentionQuery('');
        document.getElementById('post-description-textarea')?.focus();
    };

    const mentionSuggestions = useMemo(() => {
        if (!mentionQuery) return [];
        return users.filter(user =>
            user.name.toLowerCase().startsWith(mentionQuery.toLowerCase()) && user.name !== currentUser.name
        );
    }, [mentionQuery, users, currentUser.name]);


    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const reader = new FileReader();
            reader.onloadend = () => {
                setImage(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (isEditing) {
            const updatedPost = {
                ...postToEdit,
                postType,
                category,
                title,
                description,
                image,
            };
            updatePost(updatedPost);
        } else {
            const newPost = {
                id: Date.now(),
                authorName: currentUser.name,
                postType,
                category,
                title,
                description,
                image,
                timestamp: Date.now()
            };
            addPost(newPost);
        }
        closeModal();
    };

    return (
        <form onSubmit={handleSubmit}>
            <h2 style={styles.title}>{isEditing ? 'Edit Post' : 'Create a New Post'}</h2>
            <label>I want to make a...</label>
            <select value={postType} onChange={e => setPostType(e.target.value)}>
                <option value="Request">Request</option>
                <option value="Offer">Offer</option>
            </select>
            <label>Category</label>
            <select value={category} onChange={e => setCategory(e.target.value)}>
                <option value="Goods">Goods</option>
                <option value="Services">Services</option>
                <option value="Information">Information</option>
            </select>
            <label>Title</label>
            <input type="text" placeholder="e.g., Need to borrow a ladder" value={title} onChange={e => setTitle(e.target.value)} required />
            <label>Description</label>
            <div style={{ position: 'relative' }}>
                <textarea
                    id="post-description-textarea"
                    placeholder="Provide more details here... @mention"
                    value={description}
                    onChange={handleDescriptionChange}
                    style={{...styles.input, height: '100px', resize: 'vertical'}}
                    required
                />
                 {mentionSuggestions.length > 0 && (
                    <div style={{...styles.suggestionsContainer, bottom: 'calc(100% - 1rem)', left: 0, right: 0}}>
                        {mentionSuggestions.map(user => (
                            <div key={user.email} style={styles.suggestionItem} onClick={() => handleMentionSelect(user)}>
                                {user.name}
                            </div>
                        ))}
                    </div>
                )}
            </div>
             <label htmlFor="image-upload" className="btn-secondary" style={{display: 'block', textAlign: 'center', marginBottom: 'rem', cursor: 'pointer'}}>
                {image ? 'Change Image' : 'Upload an Image (Optional)'}
            </label>
            <input id="image-upload" type="file" accept="image/*" onChange={handleImageChange} style={{ display: 'none' }} />
            {image && <img src={image} alt="Preview" style={styles.imagePreview} />}
            <button type="submit" className="btn-primary" style={{width: '100%', marginTop: '1rem'}}>{isEditing ? 'Save Changes' : 'Post'}</button>
        </form>
    );
};

const Profile = ({ currentUser, posts, updateUser, openModal, addComment, userMap, users }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [name, setName] = useState(currentUser.name);
    const [profilePicture, setProfilePicture] = useState(currentUser.profilePicture);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');

    const handlePictureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const reader = new FileReader();
            reader.onloadend = () => {
                setProfilePicture(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSave = () => {
        setError('');
    
        // By default, keep the existing password
        let passwordToSet = currentUser.password;
    
        // A password change is only attempted if the new password fields are not empty.
        const isChangingPassword = newPassword || confirmPassword;
    
        if (isChangingPassword) {
            if (currentPassword !== currentUser.password) {
                setError('Current password is incorrect.');
                return;
            }
            if (newPassword.length < 1) {
                setError('New password cannot be empty.');
                return;
            }
            if (newPassword !== confirmPassword) {
                setError('New passwords do not match.');
                return;
            }
            // If all validations pass, set the new password
            passwordToSet = newPassword;
        }
    
        const updatedUser = {
            ...currentUser,
            name,
            profilePicture,
            password: passwordToSet,
        };
        
        updateUser(updatedUser);
        setIsEditing(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
    };

    const handleCancel = () => {
        setName(currentUser.name);
        setProfilePicture(currentUser.profilePicture);
        setError('');
        setIsEditing(false);
    };

    return (
        <div style={styles.profileContainer}>
            {isEditing ? (
                <div style={{width: '100%'}}>
                     <label htmlFor="profile-picture-upload" style={styles.profilePictureEditContainer}>
                        <img src={profilePicture} alt={name} style={{...styles.avatar, width: '120px', height: '120px'}} />
                        <div style={styles.profilePictureEditOverlay}>
                            <span>✏️ Change</span>
                        </div>
                    </label>
                    <input id="profile-picture-upload" type="file" accept="image/*" style={{display: 'none'}} onChange={handlePictureChange} />
                    
                    <h2 style={{...styles.title, marginTop: '1rem'}}>{currentUser.name}</h2>
                    <p style={{...styles.profileInfo, marginTop: '-1rem', marginBottom: '1.5rem'}}>{currentUser.email}</p>

                    <div style={{width: '100%', textAlign: 'right'}}>
                        <hr style={styles.hr} />
                        <h3 style={{...styles.title, textAlign: 'right', fontSize: '1.2rem'}}>Change Password</h3>
                         <label>Current Password</label>
                        <input type="password" placeholder="Enter current password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
                        
                        <label>New Password</label>
                        <input type="password" placeholder="Enter new password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />

                        <label>Confirm New Password</label>
                        <input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />

                        {error && <p style={styles.error}>{error}</p>}
                        <div style={styles.cardActions}>
                            <button className="btn-primary" onClick={handleSave}>Save Changes</button>
                            <button className="btn-secondary" onClick={handleCancel}>Cancel</button>
                        </div>
                    </div>
                </div>
            ) : (
                <>
                    <img src={currentUser.profilePicture} alt={currentUser.name} style={{...styles.avatar, width: '120px', height: '120px'}} onError={(e) => { e.currentTarget.src = `https://i.pravatar.cc/150?u=${currentUser.email}` }} />
                    <h2 style={styles.title}>{currentUser.name}</h2>
                    <p style={styles.profileInfo}>{currentUser.email}</p>
                    <p style={styles.profileInfo}>{currentUser.address}</p>
                    <button className="btn-secondary" onClick={() => setIsEditing(true)} style={{marginTop: '1rem'}}>Edit Profile</button>
                </>
            )}
            
            <hr style={styles.hr} />
            <h3 style={styles.title}>My Posts</h3>
            {posts.length > 0 ? posts.map(post => (
                <PostCard key={post.id} post={post} author={currentUser} currentUser={currentUser} openModal={openModal} addComment={addComment} userMap={userMap} users={users} />
            )) : <p style={styles.emptyState}>You haven't made any posts yet.</p>}
        </div>
    );
};


const FeedbackForm = ({ closeModal }) => {
    const [feedback, setFeedback] = useState('');
    const handleSubmit = (e) => {
        e.preventDefault();
        alert("Thank you for your feedback!");
        closeModal();
    };
    return (
        <form onSubmit={handleSubmit}>
            <h2 style={styles.title}>Provide Feedback</h2>
            <p>We'd love to hear your thoughts, suggestions, or bug reports!</p>
            <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Your feedback here..."
                style={{...styles.input, height: '120px', resize: 'vertical'}}
                required
            ></textarea>
            <button type="submit" className="btn-primary" style={{width: '100%'}}>Submit Feedback</button>
        </form>
    );
};

const CommunityGuidelines = () => (
    <div>
        <h2 style={styles.title}>Community Guidelines</h2>
        <ul style={{ paddingRight: '20px', paddingLeft: 0 }}>
            <li><strong>Be Respectful:</strong> Treat your neighbors with kindness and respect.</li>
            <li><strong>Be a Good Neighbor:</strong> Help out when you can and be reliable.</li>
            <li><strong>Keep it Local:</strong> This platform is for your immediate community.</li>
            <li><strong>No Commercial Activity:</strong> Do not use شارعنا for commercial purposes.</li>
            <li><strong>Stay Safe:</strong> Use caution when meeting neighbors. Meet in public places if possible.</li>
        </ul>
    </div>
);


const FloatingActionButton = ({ onClick, icon }) => (
    <button onClick={onClick} style={styles.fab}>
        {icon}
    </button>
);

const FeedbackButton = ({ onClick }) => (
    <button onClick={onClick} style={styles.feedbackButton}>
        Feedback
    </button>
);

// FIX: Type the styles object with React.CSSProperties to fix all style-related type errors.
const styles: { [key: string]: React.CSSProperties } = {
    appContainer: { maxWidth: '800px', margin: '0 auto', padding: '1rem', position: 'relative' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 0', borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem' },
    logo: { fontSize: '1.5rem', fontWeight: 700, color: 'var(--primary-color)', cursor: 'pointer', fontFamily: "'Tajawal', 'Inter', sans-serif" },
    nav: { display: 'flex', gap: '0.5rem', alignItems: 'center' },
    navButton: { background: 'none', border: 'none', fontSize: '1rem', color: 'var(--text-secondary-color)', cursor: 'pointer', padding: '0.5rem', position: 'relative' },
    authContainer: { background: 'var(--card-background)', padding: '2rem', borderRadius: '12px', boxShadow: 'var(--shadow)', maxWidth: '400px', margin: '4rem auto' },
    title: { textAlign: 'center', marginBottom: '1.5rem', color: 'var(--text-color)' },
    authSwitch: { textAlign: 'center', marginTop: '1rem', color: 'var(--text-secondary-color)' },
    link: { color: 'var(--primary-color)', cursor: 'pointer', textDecoration: 'underline' },
    error: { color: 'red', textAlign: 'center', marginBottom: '1rem' },
    checkboxContainer: { display: 'flex', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem' },
    controlsContainer: { display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' },
    filterContainer: { display: 'flex', gap: '0.5rem' },
    filterButton: { flex: 1, background: 'var(--secondary-color)', border: '1px solid var(--border-color)', color: 'var(--text-secondary-color)' },
    filterButtonActive: { flex: 1, background: 'var(--primary-color)', border: '1px solid var(--primary-color)', color: '#fff' },
    card: { background: 'var(--card-background)', padding: '1.5rem', borderRadius: '12px', boxShadow: 'var(--shadow)', marginBottom: '1.5rem' },
    cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' },
    authorInfo: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
    avatar: { width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover' },
    authorName: { fontWeight: 600 },
    postDate: { fontSize: '0.85rem', color: 'var(--text-secondary-color)' },
    postTitle: { fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem' },
    postDescription: { marginBottom: '1rem', color: 'var(--text-secondary-color)', wordBreak: 'break-word' },
    tag: { padding: '0.25rem 0.75rem', borderRadius: '16px', fontSize: '0.8rem', fontWeight: 500, color: '#fff' },
    cardActions: { display: 'flex', gap: '0.5rem', marginTop: '1rem', justifyContent: 'flex-end' },
    emptyState: { textAlign: 'center', color: 'var(--text-secondary-color)', padding: '2rem' },
    fab: { position: 'fixed', bottom: '2rem', left: '2rem', width: '60px', height: '60px', borderRadius: '50%', background: 'var(--primary-color)', color: '#fff', border: 'none', fontSize: '2rem', boxShadow: 'var(--shadow)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
    feedbackButton: { position: 'fixed', bottom: '2rem', right: '2rem', background: 'var(--secondary-color)', color: 'var(--primary-color)', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow)', zIndex: 1000 },
    modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000 },
    modalContent: { background: 'var(--card-background)', padding: '2rem', borderRadius: '12px', width: '90%', maxWidth: '500px', position: 'relative', maxHeight: '90vh', overflowY: 'auto' },
    closeButton: { position: 'absolute', top: '1rem', left: '1rem', background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--text-secondary-color)', cursor: 'pointer' },
    input: { width: '100%', padding: '12px', marginBottom: '1rem', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '1rem', backgroundColor: 'var(--secondary-color)' },
    profileContainer: { textAlign: 'center', background: 'var(--card-background)', padding: '2rem', borderRadius: '12px', boxShadow: 'var(--shadow)' },
    profileInfo: { color: 'var(--text-secondary-color)', marginBottom: '0.25rem' },
    hr: { border: 'none', borderTop: '1px solid var(--border-color)', margin: '1.5rem 0' },
    mapContainer: { position: 'relative', width: '100%', height: '500px', backgroundColor: '#e5e5ea', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)' },
    mapDot: { position: 'absolute', width: '12px', height: '12px', borderRadius: '50%', transform: 'translate(-50%, -50%)', border: '2px solid white', boxShadow: '0 2px 4px rgba(0,0,0,0.2)', cursor: 'pointer' },
    profilePictureEditContainer: { position: 'relative', cursor: 'pointer', width: '120px', height: '120px', margin: '0 auto', borderRadius: '50%' },
    profilePictureEditOverlay: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: 'rgba(0,0,0,0.6)',
        color: 'white',
        textAlign: 'center',
        padding: '0.5rem 0',
        fontSize: '0.9rem',
        borderBottomLeftRadius: '60px',
        borderBottomRightRadius: '60px',
    },
    postImage: {
        width: 'calc(100% + 3rem)',
        marginLeft: '-1.5rem',
        marginRight: '-1.5rem',
        marginTop: '-1.5rem',
        maxHeight: '400px',
        objectFit: 'cover',
        borderTopLeftRadius: '12px',
        borderTopRightRadius: '12px',
        marginBottom: '1rem',
    },
    imagePreview: {
        width: '100%',
        maxHeight: '200px',
        objectFit: 'contain',
        borderRadius: '8px',
        marginBottom: '1rem',
        border: '1px solid var(--border-color)'
    },
    commentSection: {
        marginTop: '1rem',
        borderTop: '1px solid var(--border-color)',
        paddingTop: '1rem',
    },
    commentsToggle: {
        background: 'none',
        border: 'none',
        color: 'var(--primary-color)',
        cursor: 'pointer',
        padding: '0',
        fontSize: '0.9rem',
        fontWeight: 600,
    },
    commentList: {
        marginTop: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
    },
    comment: {
        display: 'flex',
        gap: '0.75rem',
        alignItems: 'flex-start',
    },
    commentAvatar: {
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        objectFit: 'cover',
        marginTop: '4px',
    },
    commentInputContainer: {
        display: 'flex',
        marginTop: '1rem',
    },
    commentInput: {
        flex: 1,
        marginBottom: 0,
        borderLeft: 'none',
        borderRadius: '0 8px 8px 0',
    },
    emptyStateSmall: {
        textAlign: 'center',
        color: 'var(--text-secondary-color)',
        padding: '1rem 0',
        fontSize: '0.9rem',
    },
    suggestionsContainer: {
        position: 'absolute',
        background: 'var(--card-background)',
        border: '1px solid var(--border-color)',
        borderRadius: '8px',
        boxShadow: 'var(--shadow)',
        maxHeight: '150px',
        overflowY: 'auto',
        zIndex: 100,
        width: '100%',
        bottom: '100%',
    },
    suggestionItem: {
        padding: '0.5rem 1rem',
        cursor: 'pointer',
    },
    notificationBadge: {
        position: 'absolute',
        top: '0px',
        left: '0px',
        right: 'auto',
        background: 'red',
        color: 'white',
        borderRadius: '50%',
        width: '18px',
        height: '18px',
        fontSize: '12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 'bold',
    },
    notificationsDropdown: {
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 'auto',
        background: 'var(--card-background)',
        borderRadius: '8px',
        boxShadow: 'var(--shadow)',
        width: '300px',
        maxHeight: '400px',
        overflowY: 'auto',
        zIndex: 1100,
        border: '1px solid var(--border-color)',
    },
    notificationItem: {
        padding: '1rem',
        borderBottom: '1px solid var(--border-color)',
        fontSize: '0.9rem'
    }
};

const root = createRoot(document.getElementById('root'));
root.render(<App />);