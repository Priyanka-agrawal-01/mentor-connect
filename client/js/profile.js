// MentorConnect - Profile Page JavaScript
document.addEventListener('DOMContentLoaded', function() {
    // Check authentication status
    checkAuthStatus().then(user => {
        if (user) {
            initializeProfile(user);
        } else {
            window.location.href = 'login.html';
        }
    });

    // Initialize mobile menu toggle
    const mobileMenuButton = document.getElementById('mobile-menu-button');
    const mobileMenu = document.getElementById('mobile-menu');
    
    if (mobileMenuButton && mobileMenu) {
        mobileMenuButton.addEventListener('click', () => {
            mobileMenu.classList.toggle('hidden');
        });
    }

    // Edit profile modal
    const editProfileBtn = document.getElementById('edit-profile-btn');
    const editProfileModal = document.getElementById('edit-profile-modal');
    const closeEditModalBtn = document.getElementById('close-edit-modal');
    const cancelEditBtn = document.getElementById('cancel-edit');
    const editProfileForm = document.getElementById('edit-profile-form');

    if (editProfileBtn && editProfileModal) {
        editProfileBtn.addEventListener('click', () => {
            editProfileModal.classList.remove('hidden');
        });
    }

    if (closeEditModalBtn && editProfileModal) {
        closeEditModalBtn.addEventListener('click', () => {
            editProfileModal.classList.add('hidden');
        });
    }

    if (cancelEditBtn && editProfileModal) {
        cancelEditBtn.addEventListener('click', () => {
            editProfileModal.classList.add('hidden');
        });
    }

    // Mentorship request modal
    const requestMentorshipBtn = document.getElementById('request-mentorship-btn');
    const mentorshipRequestModal = document.getElementById('mentorship-request-modal');
    const closeMentorshipModalBtn = document.getElementById('close-mentorship-modal');
    const cancelMentorshipBtn = document.getElementById('cancel-mentorship');
    const mentorshipRequestForm = document.getElementById('mentorship-request-form');

    if (requestMentorshipBtn && mentorshipRequestModal) {
        requestMentorshipBtn.addEventListener('click', () => {
            mentorshipRequestModal.classList.remove('hidden');
        });
    }

    if (closeMentorshipModalBtn && mentorshipRequestModal) {
        closeMentorshipModalBtn.addEventListener('click', () => {
            mentorshipRequestModal.classList.add('hidden');
        });
    }

    if (cancelMentorshipBtn && mentorshipRequestModal) {
        cancelMentorshipBtn.addEventListener('click', () => {
            mentorshipRequestModal.classList.add('hidden');
        });
    }

    // Edit profile form submission
    if (editProfileForm) {
        editProfileForm.addEventListener('submit', (e) => {
            e.preventDefault();
            updateUserProfile();
        });
    }

    // Mentorship request form submission
    if (mentorshipRequestForm) {
        mentorshipRequestForm.addEventListener('submit', (e) => {
            e.preventDefault();
            sendMentorshipRequest();
        });
    }
});

// Global variables
let currentUser = null;
let profileUser = null;
let isOwnProfile = false;

// Initialize the profile page
async function initializeProfile(user) {
    currentUser = user;
    
    // Get user ID from URL parameter or use current user's ID
    const urlParams = new URLSearchParams(window.location.search);
    const userId = urlParams.get('id') || currentUser.id;
    
    // Check if viewing own profile
    isOwnProfile = userId === currentUser.id;
    
    try {
        // Fetch user data
        profileUser = await fetchUserData(userId);
        
        // Render profile data
        renderProfileData(profileUser);
        
        // Setup UI based on profile ownership
        setupProfileUI(isOwnProfile);
        
        // If not own profile, calculate and show match score
        if (!isOwnProfile) {
            const matchScore = await calculateMatchScore(userId);
            renderMatchScore(matchScore);
        }
        
    } catch (error) {
        console.error('Error initializing profile:', error);
        showToast('Error loading profile. Please try again.', 'error');
    }
}

// Fetch user data from server
async function fetchUserData(userId) {
    try {
        const response = await axios.get(`/api/users/${userId}`);
        return response.data.user;
    } catch (error) {
        console.error('Error fetching user data:', error);
        throw error;
    }
}

// Calculate match score between current user and profile user
async function calculateMatchScore(userId) {
    try {
        const response = await axios.get(`/api/users/${currentUser.id}/match/${userId}`);
        return response.data.matchScore;
    } catch (error) {
        console.error('Error calculating match score:', error);
        return null;
    }
}

// Render user profile data
function renderProfileData(user) {
    // Set profile image
    const profileImage = document.getElementById('profile-image');
    if (profileImage && user.profileImage) {
        profileImage.src = user.profileImage;
    }
    
    // Basic information
    document.getElementById('user-name').textContent = `${user.firstName} ${user.lastName}`;
    
    if (user.title) {
        document.getElementById('user-title').textContent = user.title;
    }
    
    if (user.batch) {
        document.getElementById('user-batch').textContent = user.batch;
    }
    
    if (user.branch) {
        document.getElementById('user-branch').textContent = user.branch;
        document.getElementById('profile-tile').dataset.branch = user.branch;
    }
    
    // Bio
    if (user.bio) {
        document.getElementById('user-bio').textContent = user.bio;
    } else {
        document.getElementById('user-bio').textContent = 'No bio available.';
    }
    
    // Skills
    const skillsContainer = document.getElementById('user-skills');
    if (skillsContainer) {
        if (user.skills && user.skills.length > 0) {
            skillsContainer.innerHTML = '';
            user.skills.forEach(skill => {
                const skillBadge = document.createElement('span');
                skillBadge.className = 'bg-leaf-100 text-leaf-900 px-3 py-1 rounded-full text-sm font-medium';
                skillBadge.textContent = skill;
                skillsContainer.appendChild(skillBadge);
            });
        } else {
            skillsContainer.innerHTML = '<p class="text-leaf-600">No skills listed.</p>';
        }
    }
    
    // Interests
    const interestsContainer = document.getElementById('user-interests');
    if (interestsContainer) {
        if (user.interests && user.interests.length > 0) {
            interestsContainer.innerHTML = '';
            user.interests.forEach(interest => {
                const interestBadge = document.createElement('span');
                interestBadge.className = 'border border-leaf-200 px-3 py-1 rounded-full text-sm font-medium';
                interestBadge.textContent = interest;
                interestsContainer.appendChild(interestBadge);
            });
        } else {
            interestsContainer.innerHTML = '<p class="text-leaf-600">No interests listed.</p>';
        }
    }
    
    // Career Goals
    const goalsContainer = document.getElementById('user-goals');
    if (goalsContainer) {
        if (user.careerGoals && user.careerGoals.length > 0) {
            goalsContainer.innerHTML = '';
            user.careerGoals.forEach(goal => {
                const goalBadge = document.createElement('span');
                goalBadge.className = 'bg-sun-200 text-sun-900 px-3 py-1 rounded-full text-sm font-medium';
                goalBadge.textContent = goal;
                goalsContainer.appendChild(goalBadge);
            });
        } else {
            goalsContainer.innerHTML = '<p class="text-leaf-600">No career goals listed.</p>';
        }
    }
    
    // Contact information. The server only sends the email on your own profile.
    document.getElementById('user-email').textContent = user.email || '';
    document.getElementById('user-email-container').classList.toggle('hidden', !user.email);
    document.getElementById('no-contact').classList.toggle('hidden', Boolean(user.email || user.linkedin || user.github));
    
    // Social links
    document.getElementById('user-linkedin-container').classList.toggle('hidden', !user.linkedin);
    if (user.linkedin) {
        const linkedinLink = document.getElementById('user-linkedin');
        linkedinLink.href = user.linkedin;
        linkedinLink.textContent = user.linkedin.replace('https://linkedin.com/in/', '');
    }
    
    document.getElementById('user-github-container').classList.toggle('hidden', !user.github);
    if (user.github) {
        const githubLink = document.getElementById('user-github');
        githubLink.href = user.github;
        githubLink.textContent = user.github.replace('https://github.com/', '');
    }
    
    // Badges
    const badgesContainer = document.getElementById('user-badges');
    if (badgesContainer) {
        if (user.badges && user.badges.length > 0) {
            badgesContainer.innerHTML = '';
            user.badges.forEach(badge => {
                const badgeElement = document.createElement('div');
                badgeElement.className = 'flex flex-col items-center justify-center bg-leaf-50 p-2 rounded-xl';
                badgeElement.innerHTML = `
                    <div class="w-12 h-12 flex items-center justify-center rounded-full mb-1">
                        <i class="text-white"></i>
                    </div>
                    <span class="text-xs text-center"></span>
                `;
                // Set values as classes/text rather than HTML, since they come from the server
                badgeElement.querySelector('div').classList.add(...String(badge.color || '').split(' ').filter(Boolean));
                badgeElement.querySelector('i').classList.add(...String(badge.icon || '').split(' ').filter(Boolean));
                badgeElement.querySelector('span').textContent = badge.name;
                badgesContainer.appendChild(badgeElement);
            });
        } else {
            badgesContainer.innerHTML = '<p class="col-span-full text-leaf-600">No badges earned yet.</p>';
        }
    }
    
    // Communities
    const communitiesContainer = document.getElementById('user-communities');
    if (communitiesContainer) {
        if (user.communities && user.communities.length > 0) {
            communitiesContainer.innerHTML = '';
            user.communities.forEach(community => {
                const communityElement = document.createElement('li');
                communityElement.innerHTML = `
                    <a class="flex items-center p-2 hover:bg-leaf-50 rounded-xl">
                        <span class="w-2 h-2 bg-leaf-900 rounded-full mr-2"></span>
                        <span></span>
                    </a>
                `;
                // Community names are user-created, so set them as text rather than HTML
                communityElement.querySelector('a').href = `community-detail.html?id=${encodeURIComponent(community._id)}`;
                communityElement.querySelector('a span:last-child').textContent = community.name;
                communitiesContainer.appendChild(communityElement);
            });
        } else {
            communitiesContainer.innerHTML = '<li class="text-leaf-600">Not a member of any communities.</li>';
        }
    }
    
    // Populate edit form if this is the user's own profile
    if (isOwnProfile) {
        populateEditForm(user);
    }
}

// Set up the profile UI based on whether it's the user's own profile
function setupProfileUI(isOwnProfile) {
    const editProfileBtn = document.getElementById('edit-profile-btn');
    const messageUserBtn = document.getElementById('message-user-btn');
    const onlineStatus = document.getElementById('online-status');
    
    if (isOwnProfile) {
        // Show edit button
        if (editProfileBtn) {
            editProfileBtn.classList.remove('hidden');
        }
    } else {
        // The edit button is visible by default in the page, so hide it on other people's profiles
        if (editProfileBtn) {
            editProfileBtn.classList.add('hidden');
        }

        // Show message and mentorship buttons
        if (messageUserBtn) {
            messageUserBtn.classList.remove('hidden');
            
            // Add event listener for message button
            messageUserBtn.addEventListener('click', () => {
                window.location.href = `chat.html?userId=${profileUser._id}`;
            });
        }
        
        showMentorshipStatus();
        
        // Show online status if user is online
        if (onlineStatus && profileUser.isOnline) {
            onlineStatus.classList.remove('hidden');
        }
    }
}

// Let a student request mentorship from this mentor, or show that they already have
async function showMentorshipStatus() {
    if (currentUser.userType !== 'student' || profileUser.userType !== 'mentor') return;

    try {
        const response = await axios.get(`/api/mentorships/status/${profileUser._id}`);
        renderMentorshipButton(response.data.status);
    } catch (error) {
        console.error('Error loading mentorship status:', error);
    }
}

function renderMentorshipButton(status) {
    const button = document.getElementById('request-mentorship-btn');
    const labels = {
        none: { icon: 'fa-user-plus', text: 'Request Mentorship' },
        pending: { icon: 'fa-clock', text: 'Request Sent' },
        connected: { icon: 'fa-user-check', text: 'Your Mentor' }
    };
    const { icon, text } = labels[status];
    const canRequest = status === 'none';

    button.innerHTML = `<i class="fas ${icon} mr-2"></i> ${text}`;
    button.disabled = !canRequest;
    button.classList.toggle('hover:bg-sun-300', canRequest);
    button.classList.toggle('opacity-75', !canRequest);
    button.classList.toggle('cursor-default', !canRequest);

    // New requests are only possible while the mentor is available
    button.classList.toggle('hidden', canRequest && !profileUser.availableForMentorship);
}

// Render the match score
function renderMatchScore(score) {
    if (score !== null) {
        const matchScoreContainer = document.getElementById('match-score');
        const matchPercentage = document.getElementById('match-percentage');
        
        if (matchScoreContainer && matchPercentage) {
            matchScoreContainer.classList.remove('hidden');
            const percentage = `${Math.round(score * 100)}%`;
            matchPercentage.textContent = percentage;
            document.getElementById('match-bar').style.width = percentage;
        }
    }
}

// Populate the edit profile form
function populateEditForm(user) {
    // Personal information
    document.getElementById('edit-firstName').value = user.firstName || '';
    document.getElementById('edit-lastName').value = user.lastName || '';
    document.getElementById('edit-title').value = user.title || '';
    document.getElementById('edit-batch').value = user.batch || '';
    document.getElementById('edit-branch').value = user.branch || '';
    document.getElementById('edit-bio').value = user.bio || '';
    // Shown for reference only; email can't be changed from this form
    document.getElementById('edit-email').value = user.email || '';

    // Skills and interests
    document.getElementById('edit-skills').value = user.skills ? user.skills.join(', ') : '';
    document.getElementById('edit-interests').value = user.interests ? user.interests.join(', ') : '';
    document.getElementById('edit-careerGoals').value = user.careerGoals ? user.careerGoals.join(', ') : '';
    
    // Social links
    document.getElementById('edit-linkedin').value = user.linkedin || '';
    document.getElementById('edit-github').value = user.github || '';
    
    // Mentorship availability
    document.getElementById('edit-availableForMentorship').checked = user.availableForMentorship || false;
}

// Update user profile
async function updateUserProfile() {
    const updatedProfile = {
        firstName: document.getElementById('edit-firstName').value,
        lastName: document.getElementById('edit-lastName').value,
        title: document.getElementById('edit-title').value,
        batch: document.getElementById('edit-batch').value,
        branch: document.getElementById('edit-branch').value,
        bio: document.getElementById('edit-bio').value,
        skills: document.getElementById('edit-skills').value.split(',').map(s => s.trim()).filter(Boolean),
        interests: document.getElementById('edit-interests').value.split(',').map(s => s.trim()).filter(Boolean),
        careerGoals: document.getElementById('edit-careerGoals').value.split(',').map(s => s.trim()).filter(Boolean),
        linkedin: document.getElementById('edit-linkedin').value,
        github: document.getElementById('edit-github').value,
        availableForMentorship: document.getElementById('edit-availableForMentorship').checked
    };
    
    try {
        await axios.put(`/api/users/${currentUser.id}`, updatedProfile);

        // Close modal
        document.getElementById('edit-profile-modal').classList.add('hidden');

        // Reload user data
        profileUser = await fetchUserData(currentUser.id);
        renderProfileData(profileUser);

        // Refresh the saved user so other pages show the new details
        await checkAuthStatus();

        showToast('Profile updated successfully!', 'success');
    } catch (error) {
        console.error('Error updating profile:', error);
        showToast(error.response?.data?.message || 'Error updating profile. Please try again.', 'error');
    }
}

// Send mentorship request
async function sendMentorshipRequest() {
    const mentorshipRequest = {
        mentorId: profileUser._id,
        message: document.getElementById('mentorship-message').value,
        goals: document.getElementById('mentorship-goals').value,
        duration: document.getElementById('mentorship-duration').value
    };
    
    const submitButton = document.querySelector('#mentorship-request-form button[type="submit"]');
    submitButton.disabled = true;

    try {
        await axios.post('/api/mentorships/requests', mentorshipRequest);
        renderMentorshipButton('pending');
        
        // Close modal
        document.getElementById('mentorship-request-modal').classList.add('hidden');
        
        // Reset form
        document.getElementById('mentorship-request-form').reset();
        
        showToast('Request sent! You will be connected if the mentor accepts it.', 'success');
    } catch (error) {
        console.error('Error sending mentorship request:', error);
        showToast(error.response?.data?.message || 'Error sending mentorship request. Please try again.', 'error');
    } finally {
        submitButton.disabled = false;
    }
}

// Show toast notification
function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    const toastIcon = document.getElementById('toast-icon');
    
    if (!toast || !toastMessage || !toastIcon) return;
    
    // Set message
    toastMessage.textContent = message;
    
    // Set icon based on type
    if (type === 'success') {
        toastIcon.innerHTML = '<i class="fas fa-check-circle text-xl"></i>';
        toastIcon.className = 'text-leaf-800 mr-3';
    } else {
        toastIcon.innerHTML = '<i class="fas fa-exclamation-circle text-xl"></i>';
        toastIcon.className = 'text-red-600 mr-3';
    }
    
    // Show toast
    toast.classList.remove('hidden', 'translate-y-full', 'opacity-0');
    
    // Hide toast after 3 seconds
    setTimeout(() => {
        toast.classList.add('translate-y-full', 'opacity-0');
        setTimeout(() => {
            toast.classList.add('hidden');
        }, 300);
    }, 3000);
}
